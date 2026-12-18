# Security

## Report a vulnerability privately

If you received a private build, contact its distributor privately. For a public checkout, use **Security → Report a vulnerability** on the Office Bot repository if enabled. See [GitHub’s private reporting instructions](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately). If neither channel is available, request a private contact in a public issue without describing the vulnerability.

Include the app version or commit, macOS version, processor, CLI versions, effective permissions, expected boundary and a minimal reproduction with synthetic files. Omit credentials, account IDs, home paths, private repositories, real conversations, raw logs and databases. Keep sensitive details out of public issues, pull requests and screenshots. Rotate exposed credentials immediately.

The current target for reports is the 0.1.0 source preview. There is no promised support window for older builds.

## Try Office Bot safely

- Check the origin of the source archive before building. Local trial images lack Developer ID and notarization. Do not disable Gatekeeper. Never distribute a debugger-enabled test build.
- Treat prompts, imported files, model output and tool suggestions as untrusted. Review command arguments, targets and file changes yourself. A model can misunderstand a request or follow malicious instructions embedded in a document.
- Start with **Workspace**, **Ask when needed** and Computer Use off. Use a disposable folder or separate OS account. Limit the credentials, applications and CLI integrations available to that account.
- If an agent does something unexpected, stop it, quit the app, check local and remote effects, and secure affected accounts before retrying. Keep sanitized evidence for a private report.

See [Privacy and access](PRIVACY.md) for what the default settings permit and where local copies can remain.
