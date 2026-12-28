{
  description = "Paraclet : il se tient derrière toi. Conseiller de pentest qui observe tmux en lecture seule.";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    # Sources de Blood au tag de la toolchain : fournissent hors ligne les
    # paquets officiels verrouillés dans package.lock (regex, toml).
    blood-src = {
      url = "github:anomalyco/blood/v0.0.25";
      flake = false;
    };
  };

  outputs =
    {
      self,
      nixpkgs,
      blood-src,
    }:
    let
      # La toolchain Blood n'est publiée que pour x86_64-linux (et arm64, non testé ici).
      system = "x86_64-linux";
      pkgs = nixpkgs.legacyPackages.${system};
      clang = pkgs.llvmPackages_19.clang;
      blood = pkgs.callPackage ./nix/blood.nix { inherit clang; };
      paraclet = pkgs.callPackage ./nix/package.nix {
        inherit blood;
        bloodSrc = blood-src;
      };
      paraclet-static = paraclet.override { static = true; };
      release = pkgs.callPackage ./nix/release.nix { inherit paraclet-static; };
      # Documentation (mdBook), publiée sur GitHub Pages.
      docs = pkgs.runCommand "paraclet-docs" { nativeBuildInputs = [ pkgs.mdbook ]; } ''
        cp -r ${./docs} docs
        chmod -R u+w docs
        mdbook build docs --dest-dir $out
      '';
    in
    {
      packages.${system} = {
        inherit
          blood
          paraclet
          paraclet-static
          release
          docs
          ;
        default = paraclet;
      };

      apps.${system}.default = {
        type = "app";
        program = "${paraclet}/bin/paraclet";
        meta.description = "Lance Paraclet (attach par défaut)";
      };

      devShells.${system}.default = pkgs.mkShell {
        name = "paraclet";
        packages = [
          blood
          clang
          pkgs.tmux
          pkgs.curl
          pkgs.socat
          pkgs.util-linux
          pkgs.git
          pkgs.jq
          pkgs.mdbook
          pkgs.zig
        ];
        shellHook = ''
          echo "paraclet : $(blood --version)"
          echo "  blood test        tests"
          echo "  blood build -o paraclet   binaire"
          echo "  scripts/e2e.sh    scénario de bout en bout"
          echo "  mdbook serve docs documentation"
        '';
      };

      checks.${system} = {
        inherit paraclet;
        # Les fichiers embarqués doivent refléter web/.
        assets =
          pkgs.runCommand "paraclet-assets-a-jour"
            {
              nativeBuildInputs = [ pkgs.coreutils ];
            }
            ''
              cp -r ${self}/. src && chmod -R u+w src && cd src
              bash scripts/gen-assets.sh --check
              touch $out
            '';
      };

      formatter.${system} = pkgs.nixfmt-rfc-style;
    };
}
