# Contributing

## Scope

Contributions should focus on reproducible behavior, tests and documentation.
Do not submit real wallet secrets, recovery phrases, private keys, backups,
tokens or Mainnet funds.

## Development checks

```sh
cd wallet-light-core
npm ci
npm test

cd ../wallet-light-app
npm ci
npm test

cd ../wallet-android
npm ci
npm test
```

Run the focused test for the component changed. Add a regression test when
fixing behavior.

## Pull requests

Before submitting a change, verify that it:

- does not weaken fail-closed Mainnet behavior;
- does not expose seeds or keys;
- does not claim official SLIP-0044 assignment;
- includes test results and platform limitations;
- updates affected README and changelog text.

The maintainers must resolve the component licensing decision before merging
code whose rights status is unclear.
