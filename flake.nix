{
  description = "Paraclet : il se tient derrière toi. Un conseiller de pentest qui observe tmux en lecture seule.";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      # Blood ne publie une toolchain Nix-compatible que pour x86_64-linux.
      system = "x86_64-linux";
      pkgs = nixpkgs.legacyPackages.${system};
      blood = pkgs.callPackage ./nix/blood.nix { clang = pkgs.llvmPackages_19.clang; };
    in
    {
      packages.${system} = {
        inherit blood;
      };

      devShells.${system}.default = pkgs.mkShell {
        name = "paraclet";
        packages = [
          blood
          pkgs.llvmPackages_19.clang
          pkgs.tmux
          pkgs.curl
          pkgs.git
          pkgs.jq
          pkgs.mdbook
        ];
      };

      formatter.${system} = pkgs.nixfmt-rfc-style;
    };
}
