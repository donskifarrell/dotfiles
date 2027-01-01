# Override only the BBM input for a desktop recovery without private Git access.
{
  inputs.nixpkgs = { }; # The parent flake supplies its locked input.
  outputs = _: { recoveryOnly = true; };
}
