# Toolchain Blood (https://blood-lang.org) empaquetée depuis l'archive officielle.
#
# L'archive contient le compilateur `blood` et sa bibliothèque standard
# précompilée (`std-store`), qui doivent rester côte à côte. Le binaire ne
# dépend que de la glibc : autoPatchelfHook suffit. Blood compile via Clang 16+,
# fourni ici par `BLOOD_CC` et le PATH.
{
  lib,
  stdenvNoCC,
  fetchurl,
  autoPatchelfHook,
  makeWrapper,
  clang,
}:

stdenvNoCC.mkDerivation (finalAttrs: {
  pname = "blood";
  version = "0.0.25";

  # Empreinte publiée dans SHA256SUMS.txt de la release v0.0.25.
  src = fetchurl {
    url = "https://github.com/anomalyco/blood/releases/download/v${finalAttrs.version}/blood-${finalAttrs.version}-linux-x86_64.tar.gz";
    sha256 = "0c5e90877eda2a174500dbe02f37b35b0c5e771a7e60919b3eb42cb517fd7e84";
  };

  sourceRoot = ".";
  dontConfigure = true;
  dontBuild = true;
  # Le std-store contient des objets précompilés : on ne les retouche pas.
  dontStrip = true;

  nativeBuildInputs = [
    autoPatchelfHook
    makeWrapper
  ];

  installPhase = ''
    runHook preInstall
    mkdir -p $out/lib/blood $out/bin
    cp -r blood blood-dev std-store share LICENSE THIRD-PARTY-NOTICES.md UNICODE-LICENSE.txt $out/lib/blood/
    makeWrapper $out/lib/blood/blood $out/bin/blood \
      --prefix PATH : ${lib.makeBinPath [ clang ]} \
      --set-default BLOOD_CC ${clang}/bin/clang
    runHook postInstall
  '';

  doInstallCheck = true;
  installCheckPhase = ''
    export HOME=$TMPDIR
    $out/bin/blood --version | grep -q "blood ${finalAttrs.version}"
  '';

  meta = {
    description = "Compilateur du langage Blood (pré-alpha)";
    homepage = "https://blood-lang.org";
    license = lib.licenses.mit;
    platforms = [ "x86_64-linux" ];
    sourceProvenance = [ lib.sourceTypes.binaryNativeCode ];
    mainProgram = "blood";
  };
})
