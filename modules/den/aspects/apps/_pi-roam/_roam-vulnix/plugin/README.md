# Vulnix

Open Vulnix in the Coding sidebar as the Pi owner. Refresh reads the two daily reports on the server. It does not run a scan. Counts show distinct package, version and CVE combinations per host. Unknown means no CVSS v3 score.

Assess with AI sends all displayed reports, including findings hidden by filters, to the configured OpenAI provider. It creates a private session under the dotfiles project. The assessment session blocks all tool calls. Keep the plugin active while assessments run. Verify any claims about the running systems separately.

The project and provider IDs in server.ts belong to this Pi installation. Check them before you use another installation. A failed start can leave an empty private session.
