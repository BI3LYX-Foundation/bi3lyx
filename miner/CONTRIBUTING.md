# Contributing

Do not weaken the Mainnet bootstrap safeguards or remove the peer and
synchronization checks. Add tests for RPC failures and template validation.

## Checks

```sh
go test ./...
go build ./...
```

Do not submit RPC credentials, cookies, addresses tied to real wallets,
private keys or Mainnet mining results as reproducibility fixtures.
