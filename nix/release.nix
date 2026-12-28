# Archive de release pour les distributions sans Nix : binaire statique (musl),
# exemples de configuration et d'engagement, licences des polices.
{
  lib,
  runCommand,
  gnutar,
  gzip,
  file,
  paraclet-static,
}:

let
  name = "paraclet-${paraclet-static.version}-x86_64-linux";
  root = ../.;
in
runCommand "${name}.tar.gz"
  {
    nativeBuildInputs = [
      gnutar
      gzip
      file
    ];
  }
  ''
    mkdir -p ${name}
    cp ${paraclet-static}/bin/paraclet ${name}/paraclet
    chmod 755 ${name}/paraclet
    # Garde-fou : la release doit être un binaire statique.
    file ${name}/paraclet | grep -q "statically linked"
    cp ${root + "/README.md"} ${name}/README.md
    cp ${root + "/config.example.toml"} ${name}/config.example.toml
    cp ${root + "/engagement.example.md"} ${name}/engagement.example.md
    cp ${root + "/web/fonts/OFL.txt"} ${name}/LICENCE-POLICES.txt
    mkdir -p $out
    tar --sort=name --owner=0 --group=0 --numeric-owner --mtime=@1 -czf $out/${name}.tar.gz ${name}
    (cd $out && sha256sum ${name}.tar.gz > ${name}.tar.gz.sha256)
  ''
