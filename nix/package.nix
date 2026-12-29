# Paraclet package, built offline in the Nix sandbox.
#
# Blood dependencies (regex, toml) are normally downloaded by `blood pkg fetch`
# from the Blood repository. Here the package cache is rebuilt from the Blood
# sources at the toolchain tag: each package.lock entry (`hash`, `path`) becomes
# `$BLOOD_PKG_CACHE/<hash>`, an exact copy of the `pkg/<name>` folder. Blood
# checks the hash again when it reads it.
#
# `static = true` builds a static binary (musl, through zig cc) for the release
# aimed at distributions without Nix.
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
  version = "0.2.2";
  # zig cc adapter for Blood: zig rejects a few options Blood passes to clang.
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

  # The binary Blood produces is already optimized and stripped.
  dontStrip = true;

  configurePhase = ''
    runHook preConfigure
    export HOME=$TMPDIR
    export BLOOD_PKG_CACHE=$TMPDIR/blood-pkgs
    mkdir -p $BLOOD_PKG_CACHE
    # Pinned packages: (blake3 hash, folder in the Blood sources).
    awk -F'"' '/hash: "blake3:/ { split($2, h, ":"); hash = h[2] } /path: "/ { print hash, $2 }' package.lock |
      while read -r hash path; do
        cp -r ${bloodSrc}/$path $BLOOD_PKG_CACHE/$hash
        chmod -R u+w $BLOOD_PKG_CACHE/$hash
      done
    # Provenance receipts (see scripts/update-blood-receipts.sh).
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

  # Tests run tmux (isolated server), curl and local sockets.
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
    description = "Pentest advisor that watches tmux read-only";
    homepage = "https://github.com/Yunor743/paraclet";
    platforms = [ "x86_64-linux" ];
    mainProgram = "paraclet";
  };
}
