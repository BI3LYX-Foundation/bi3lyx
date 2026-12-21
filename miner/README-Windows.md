# BI3LYX Miner for Windows

This is an experimental solo CPU miner for BI3LYX Mainnet. It uses one or two
CPU threads. It does not use a pool, a GPU or an outside mining service, and
it never starts by itself.

`bi3lyx-miner.exe` is a command-line program: there is no window or menu entry.
Run it from PowerShell or the Command Prompt.

## Proof of work: yespower from block 1800

From block 1800, BI3LYX blocks are mined with yespower. The miner reads the
algorithm from Core's block template, so it needs **BI3LYX Core 1.3.0 or
newer**. Each thread uses about 8 MiB of memory.

## Requirements

- Windows 10 or 11, 64-bit.
- BI3LYX Core 1.3.0 or newer, installed and running on the same computer
  (`bi3lyx-1.3.0-win64-setup.exe`), fully synchronised and connected to at
  least one peer.
- A BI3LYX Mainnet SegWit receiving address (`bi3...`). Only the public
  address is needed: never give the miner a private key, a seed phrase or a
  wallet file.

## Configure Core

Core keeps its data in `%LOCALAPPDATA%\BI3LYX`, or in `%APPDATA%\BI3LYX` if
that folder already exists from an older install. Open `bi3lyx.conf` in that
folder (create it if needed, for example with Notepad) and add:

```ini
server=1
rpcbind=127.0.0.1
rpcallowip=127.0.0.1
rpcport=19332
```

Then close and restart BI3LYX Core. Core writes a `.cookie` file in the same
folder; the miner reads it to talk to Core. Do not copy RPC passwords into the
miner, open port 19332 in the Windows firewall, or bind RPC to a public
address.

## Start mining

1. Unzip `bi3lyx-miner-<version>-win64.zip`, for example to
   `C:\BI3LYX\miner`.
2. Open PowerShell in that folder (in Explorer: Shift + right-click, "Open
   PowerShell window here").
3. Run:

   ```powershell
   .\bi3lyx-miner.exe --address bi3... --threads 1
   ```

The miner finds Core's data folder by itself, the same way Core does. If Core
uses another folder (you started it with `-datadir`), give the same folder:

```powershell
.\bi3lyx-miner.exe --address bi3... --threads 1 --datadir "D:\BI3LYX-data"
```

Press **Ctrl+C** to stop. `--threads` accepts 1 or 2. Run
`.\bi3lyx-miner.exe --help` for all options.

Windows SmartScreen may warn the first time because the program is new.
Check the file first (next section), then choose "More info" and "Run anyway".

## Check the download

Compare the SHA-256 of the zip with the line in the signed `SHA256SUMS` file
of the release:

```powershell
Get-FileHash .\bi3lyx-miner-<version>-win64.zip -Algorithm SHA256
```

The value must match exactly. `SHA256SUMS.asc` is the GPG signature of
`SHA256SUMS` by the BI3LYX release key.

## Common messages

- **read Core RPC cookie: open ...\.cookie**: Core is not running, or
  it uses another data folder. Start Core, or give `--datadir`.
- **Core RPC is reachable, but Core has no active P2P peers**: Core has no
  peer yet. Wait, or look at Window > Peers in Core.
- **BI3LYX Core is still syncing Mainnet**: wait until Core is fully
  synchronised. The miner refuses work before that.

## Rewards

The miner sends a solved block only to your local Core, which checks it fully
before accepting it. A CPU miner does not guarantee a reward and may use a lot
of power. A block reward becomes spendable after 100 confirmations (100 more
blocks).

## Bootstrap mode

`--bootstrap-once` is only for the one-time, separately approved Mainnet
Genesis bootstrap (see `README.md` in the source). Normal miners never need it.
