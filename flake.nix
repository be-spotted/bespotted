{
  description = "Bespotted development environment (Expo 56, Android 36, Rust)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
    rust-overlay = {
      url = "github:oxalica/rust-overlay";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    android-nixpkgs = {
      url = "github:tadfisher/android-nixpkgs";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { self, nixpkgs, flake-utils, rust-overlay, android-nixpkgs }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        overlays = [ (import rust-overlay) ];
        pkgs = import nixpkgs { inherit system overlays; config.allowUnfree = true; };
        androidSdk = android-nixpkgs.sdk.${system} (sdkPkgs: with sdkPkgs; [
          build-tools-35-0-0
          build-tools-36-0-0
          cmake-3-22-1
          cmdline-tools-latest
          ndk-27-1-12297006
          platform-tools
          platforms-android-36
        ]);
        rust = pkgs.rust-bin.stable.latest.default.override {
          extensions = [ "rust-src" "rustfmt" "clippy" ];
        };
      in {
        devShells.default = pkgs.mkShell {
          packages = with pkgs; [
            androidSdk
            nodejs_24
            jdk17
            rust
            cargo-watch
            pkg-config
            openssl
            sqlite
            clang
            cmake
            ninja
            watchman
          ];

          ANDROID_HOME = "${androidSdk}/share/android-sdk";
          ANDROID_SDK_ROOT = "${androidSdk}/share/android-sdk";
          JAVA_HOME = pkgs.jdk17.home;
          NDK_HOME = "${androidSdk}/share/android-sdk/ndk/27.1.12297006";

          shellHook = ''
            workspace_root="$(git -C "$PWD" rev-parse --show-toplevel 2>/dev/null || pwd)"
            export PATH="$ANDROID_HOME/platform-tools:$PATH"
            export GRADLE_USER_HOME="$workspace_root/.gradle"
            export CARGO_TARGET_DIR="$workspace_root/backend/target"
            echo "Bespotted dev shell: Node $(node --version), Rust $(rustc --version | cut -d' ' -f2), Android API 36"
          '';
        };

        formatter = pkgs.nixfmt-rfc-style;
      });
}
