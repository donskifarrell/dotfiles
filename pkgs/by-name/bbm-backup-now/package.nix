# `bbm-backup-now` — fresh bbm backup: eachtrach snapshots the db, abhaile pulls
# it and points /var/lib/bbm-backup/latest at it (services/bbm-backup.nix).
# Needs ssh root@eachtrach (df's key) and sudo on abhaile.
{
  writeShellApplication,
  openssh,
}:
writeShellApplication {
  name = "bbm-backup-now";
  runtimeInputs = [ openssh ];
  text = ''
    echo "eachtrach: snapshotting"
    ssh eachtrach systemctl start bbm-snapshot.service # oneshot: returns when done
    echo "abhaile: pulling"
    sudo systemctl start bbm-backup-pull-now.service
    echo "latest -> $(sudo readlink /var/lib/bbm-backup/latest)"
  '';
}
