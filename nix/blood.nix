# Blood toolchain (https://blood-lang.org) packaged from the official archive.
#
# The archive holds the `blood` compiler and its precompiled standard library
# (`std-store`), which must stay side by side. The binary only depends on
# glibc, so autoPatchelfHook is enough. Blood compiles through Clang 16+,
# provided here through `BLOOD_CC` and the PATH.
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

  # Hash published in SHA256SUMS.txt of the v0.0.25 release.
  src = fetchurl {
    url = "https://github.com/anomalyco/blood/releases/download/v${finalAttrs.version}/blood-${finalAttrs.version}-linux-x86_64.tar.gz";
    sha256 = "0c5e90877eda2a174500dbe02f37b35b0c5e771a7e60919b3eb42cb517fd7e84";
  };

  sourceRoot = ".";
  dontConfigure = true;
  dontBuild = true;
  # The std-store holds precompiled objects: leave them untouched.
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
    description = "Compiler for the Blood language (pre-alpha)";
    homepage = "https://blood-lang.org";
    license = lib.licenses.mit;
    platforms = [ "x86_64-linux" ];
    sourceProvenance = [ lib.sourceTypes.binaryNativeCode ];
    mainProgram = "blood";
  };
})
