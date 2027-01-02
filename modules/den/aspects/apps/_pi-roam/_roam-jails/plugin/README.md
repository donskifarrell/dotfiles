# Local jails

Only a Pi owner can create a jail. Select **Machines → Local jail**. Browse to a project directory.
Select **Inspect folder**. Configure access and select **Review permissions**. Check writable folders
and network access before you approve. **Make** writes a file only if you select **Save to jail.nix**.

Select `/workspace` as the project folder. Restrict other machines, especially **This device**, before
you grant access to a session. A jail does not revoke other machine or plugin permissions.

To reload a project file, select **Refresh jail** in the machine settings. Check the changes before you
approve. Connections reset and temporary files can be lost. See the backend README for limitations.
