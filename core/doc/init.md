Sample init scripts and service configuration for BI3LYX Node
==========================================================

Sample scripts and configuration files for systemd, Upstart and OpenRC
can be found in the contrib/init folder.

    contrib/init/bi3lyx-node.service:    systemd service unit configuration
    contrib/init/bi3lyx-node.openrc:     OpenRC compatible SysV style init script
    contrib/init/bi3lyx-node.openrcconf: OpenRC conf.d file
    contrib/init/bi3lyx-node.conf:       Upstart service configuration file
    contrib/init/bi3lyx-node.init:       CentOS compatible SysV style init script

Service User
---------------------------------

All three Linux startup configurations assume the existence of a "bi3lyx" user
and group.  They must be created before attempting to use these scripts.
The macOS configuration assumes BI3LYX Node will be set up for the current user.

Configuration
---------------------------------

Running BI3LYX Node as a daemon does not require any manual configuration. You may
set the `rpcauth` setting in the `bi3lyx.conf` configuration file to override
the default behaviour of using a special cookie for authentication.

This password does not have to be remembered or typed as it is mostly used
as a fixed token that BI3LYX Node and client programs read from the configuration
file, however it is recommended that a strong and secure password be used
as this password is security critical to securing the wallet should the
wallet be enabled.

If BI3LYX Node is run with the "-server" flag (set by default), and no rpcpassword is set,
it will use a special cookie file for authentication. The cookie is generated with random
content when the daemon starts, and deleted when it exits. Read access to this file
controls who can access it through RPC.

By default the cookie is stored in the data directory, but its location can be
overridden with the option `-rpccookiefile`. Default file permissions for the
cookie are "owner" (i.e. user read/writeable) via default application-wide file
umask of `0077`, but these can be overridden with the `-rpccookieperms` option.

This allows for running BI3LYX Node without having to do any manual configuration.

`conf`, `pid`, and `wallet` accept relative paths which are interpreted as
relative to the data directory. `wallet` *only* supports relative paths.

The example configuration is available at `share/examples/bi3lyx.conf`.

Paths
---------------------------------

### Linux

All three configurations assume several paths that might need to be adjusted.

    Binary:              /usr/bin/bi3lyx-node
    Configuration file:  /etc/bi3lyx/bi3lyx.conf
    Data directory:      /var/lib/bi3lyx
    PID file:            /var/run/bi3lyx/bi3lyx.pid (OpenRC and Upstart) or
                         /run/bi3lyx/bi3lyx.pid (systemd)
    Lock file:           /var/lock/subsys/bi3lyx-node (CentOS)

The PID directory (if applicable) and data directory should both be owned by the
bi3lyx user and group. It is advised for security reasons to make the
configuration file and data directory only readable by the bi3lyx user and
group. Access to bi3lyx-cli and other BI3LYX RPC clients can then be
controlled by group membership.

NOTE: When using the systemd .service file, the creation of the aforementioned
directories and the setting of their permissions is automatically handled by
systemd. directories are given a permission of 710, giving the bi3lyx group
access to files under it _if_ the files themselves give permission to the
bi3lyx group to do so. This does not allow
for the listing of files under the directory.

NOTE: It is not currently possible to override `datadir` in
`/etc/bi3lyx/bi3lyx.conf` with the current systemd, OpenRC, and Upstart init
files out-of-the-box. This is because the command line options specified in the
init files take precedence over the configuration in
`/etc/bi3lyx/bi3lyx.conf`. However, some init systems have their own
configuration mechanisms that would allow for overriding the command line
options specified in the init files (e.g. setting `BI3LYX_NODE_DATADIR` for
OpenRC).

### macOS

    Binary:              /usr/local/bin/bi3lyx-node
    Configuration file:  `bi3lyx.conf` in the BI3LYX data directory
    Data directory:      BI3LYX-specific data directory

Installing Service Configuration
-----------------------------------

### systemd

Installing this .service file consists of just copying it to
/usr/lib/systemd/system directory, followed by the command
`systemctl daemon-reload` in order to update running systemd configuration.

To test, run `systemctl start bi3lyx-node` and to enable for system startup run
`systemctl enable bi3lyx-node`

NOTE: When installing for systemd in Debian/Ubuntu the .service file needs to be copied to the /lib/systemd/system directory instead.

### OpenRC

Rename bi3lyx-node.openrc to bi3lyx-node and drop it in /etc/init.d. Double
check ownership and permissions and make it executable. Test it with
`/etc/init.d/bi3lyx-node start` and configure it to run on startup with
`rc-update add bi3lyx-node`

### Upstart (for Debian/Ubuntu based distributions)

Upstart is the default init system for Debian/Ubuntu versions older than 15.04. If you are using version 15.04 or newer and haven't manually configured upstart you should follow the systemd instructions instead.

Drop bi3lyx-node.conf in /etc/init. Test by running `service bi3lyx-node start`
it will automatically start on reboot.

NOTE: This script is incompatible with CentOS 5 and Amazon Linux 2014 as they
use old versions of Upstart and do not supply the start-stop-daemon utility.

### CentOS

Copy bi3lyx-node.init to /etc/init.d/bi3lyx-node. Test by running `service bi3lyx-node start`.

Using this script, you can adjust the path and flags to BI3LYX Node by setting
the BI3LYX_NODE_BIN and BI3LYX_NODE_OPTS environment variables in
/etc/sysconfig/bi3lyx-node. You can also use the DAEMONOPTS environment variable here.

### macOS

Copy org.bi3lyx.node.plist into ~/Library/LaunchAgents. Load the launch agent by
running `launchctl load ~/Library/LaunchAgents/org.bi3lyx.node.plist`.

This Launch Agent will cause BI3LYX Node to start whenever the user logs in.

NOTE: This approach is intended for those wanting to run BI3LYX Node as the current user.
You will need to modify org.bi3lyx.node.plist if you intend to use it as a
Launch Daemon with a dedicated BI3LYX user.

Auto-respawn
-----------------------------------

Auto respawning is currently only configured for Upstart and systemd.
Reasonable defaults have been chosen but YMMV.
