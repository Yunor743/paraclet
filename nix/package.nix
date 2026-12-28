# Paquet Paraclet, construit hors ligne dans le bac à sable de Nix.
#
# Les dépendances Blood (regex, toml) sont normalement téléchargées par
# `blood pkg fetch` depuis le dépôt de Blood. Ici, le cache de paquets est
# reconstruit à partir des sources de Blood au tag de la toolchain : chaque
# entrée de package.lock (`hash`, `path`) devient `$BLOOD_PKG_CACHE/<empreinte>`,
# copie exacte du dossier `pkg/<nom>`. Blood revérifie l'empreinte à la lecture.
#
# `static = true` produit un binaire statique (musl, via zig cc) pour la
# release destinée aux distributions sans Nix.
{
  lib,
  stdenv,
  blood,
  bloodSrc,
  makeWrapper,
  tmux,
  curl,
  zig,
  static ? false,
}:

let
  version = "0.1.0";
  # Adaptateur zig cc pour Blood : zig refuse quelques options que Blood passe à clang.
  zigCc = target: ''
    mkdir -p $TMPDIR/zig-cc
    cat > $TMPDIR/zig-cc/cc <<'EOF'
    #!${stdenv.shell}
    args=()
    for a in "$@"; do
      case "$a" in
        --|--target=*|-Wl,--push-state|-Wl,--pop-state|-Wl,--as-needed|-Wl,-z,pack-relative-relocs) ;;
        -march=*) m=''${a#-march=}; args+=("-mcpu=''${m//-/_}") ;;
        *) args+=("$a") ;;
      esac
    done
    exec ${zig}/bin/zig cc -target ${target} "''${args[@]}"
    EOF
    chmod +x $TMPDIR/zig-cc/cc
    export BLOOD_CC=$TMPDIR/zig-cc/cc
    export ZIG_GLOBAL_CACHE_DIR=$TMPDIR/zig-cache
    export ZIG_LOCAL_CACHE_DIR=$TMPDIR/zig-cache
  '';
in
stdenv.mkDerivation {
  pname = if static then "paraclet-static" else "paraclet";
  inherit version;

  src = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [
      ../package.blood
      ../package.lock
      ../src
      ../tests
      ../web
      ../config.example.toml
    ];
  };

  nativeBuildInputs = [
    blood
    makeWrapper
  ];
  nativeCheckInputs = [
    tmux
    curl
  ];

  # Le binaire produit par Blood est déjà optimisé et dépouillé.
  dontStrip = true;

  configurePhase = ''
    runHook preConfigure
    export HOME=$TMPDIR
    export BLOOD_PKG_CACHE=$TMPDIR/blood-pkgs
    mkdir -p $BLOOD_PKG_CACHE
    # Paquets verrouillés : (empreinte blake3, dossier dans les sources de Blood).
    awk -F'"' '/hash: "blake3:/ { split($2, h, ":"); hash = h[2] } /path: "/ { print hash, $2 }' package.lock |
      while read -r hash path; do
        cp -r ${bloodSrc}/$path $BLOOD_PKG_CACHE/$hash
        chmod -R u+w $BLOOD_PKG_CACHE/$hash
      done
    # Reçus de provenance (voir scripts/update-blood-receipts.sh).
    for f in ${./blood-receipts}/receipt.*; do
      cp "$f" "$BLOOD_PKG_CACHE/''${f##*/receipt}"
    done
    ${lib.optionalString static (zigCc "x86_64-linux-musl")}
    runHook postConfigure
  '';

  buildPhase = ''
    runHook preBuild
    blood build --frozen -o paraclet
    runHook postBuild
  '';

  # Les tests lancent tmux (serveur isolé), curl et des sockets locales.
  doCheck = !static;
  checkPhase = ''
    runHook preCheck
    blood test --frozen --all-reaching
    runHook postCheck
  '';

  installPhase = ''
    runHook preInstall
    install -Dm755 paraclet $out/bin/paraclet
    install -Dm644 config.example.toml $out/share/paraclet/config.example.toml
    ${lib.optionalString (!static) ''
      wrapProgram $out/bin/paraclet --prefix PATH : ${
        lib.makeBinPath [
          tmux
          curl
        ]
      }
    ''}
    runHook postInstall
  '';

  meta = {
    description = "Conseiller de pentest qui observe tmux en lecture seule";
    homepage = "https://github.com/Yunor743/paraclet";
    platforms = [ "x86_64-linux" ];
    mainProgram = "paraclet";
  };
}
