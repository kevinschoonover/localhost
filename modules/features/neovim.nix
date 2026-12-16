{ ... }:
{
  flake.nixosModules.neovim = { pkgs, ... }: {
    # programs.neovim wraps `package` with pkgs.wrapNeovim. The wrapper must come
    # from the same nixpkgs as the package: unstable's neovim 0.13 renamed its
    # desktop file to org.neovim.nvim.desktop, which the stable wrapper does not
    # know, so the stable one fails the build.
    nixpkgs.overlays = [
      (final: _prev: { wrapNeovim = final.unstable.wrapNeovim; })
    ];
    programs.neovim = {
      enable = true;
      defaultEditor = true;
      package = pkgs.unstable.neovim-unwrapped;
      viAlias = true;
      vimAlias = true;
    };
  };
}
