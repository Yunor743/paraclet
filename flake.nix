{
  description = "Paraclet: it stands behind you. A pentest advisor that watches tmux read-only.";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    # Blood sources at the toolchain tag: they provide, offline, the official
    # packages pinned in package.lock (regex, toml).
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
      # The Blood toolchain is only published for x86_64-linux (and arm64, not tested here).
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
      # Documentation (mdBook), published on GitHub Pages.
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
        meta.description = "Runs Paraclet (attach by default)";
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
          # Only to check the web UI's scripts parse (node --check).
          pkgs.nodejs
          # The presentation (slides/, Slidev).
          pkgs.slidev-cli
          # scripts/build-slides.sh: the PDF, from screenshots.
          pkgs.chromium
          pkgs.img2pdf
          pkgs.python3
        ];
        shellHook = ''
          echo "paraclet: $(blood --version)"
          echo "  blood test        tests"
          echo "  blood build -o paraclet   binary"
          echo "  scripts/e2e.sh    end-to-end scenario"
          echo "  mdbook serve docs documentation"
          echo "  slidev slides/slides.md   presentation (scripts/build-slides.sh: dist + PDF)"
        '';
      };

      checks.${system} = {
        inherit paraclet;
        # Embedded files must match web/ and config.example.toml.
        assets =
          pkgs.runCommand "paraclet-assets-up-to-date"
            {
              nativeBuildInputs = [ pkgs.coreutils ];
            }
            ''
              cp -r ${self}/. src && chmod -R u+w src && cd src
              bash scripts/gen-assets.sh --check
              touch $out
            '';
        # The web UI's scripts must parse: a broken one leaves the UI blank.
        web-syntax =
          pkgs.runCommand "paraclet-web-syntax"
            {
              nativeBuildInputs = [ pkgs.nodejs ];
            }
            ''
              for f in ${self}/web/*.js; do node --check "$f"; done
              touch $out
            '';
      };

      formatter.${system} = pkgs.nixfmt-rfc-style;
    };
}
