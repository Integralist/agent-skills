# Deployment Security

Use this when work deploys a service, makes one reachable, or changes who can
sign in, especially for software the team didn't write. A diff can't show a
setting that is missing. Read the official docs or source for the deployed
version and compare its defaults with the configuration.

## Checks

1. **Built-in access:** Find every account, password, token, or key the software
   creates on first start. Turn each one off or give it a unique value from the
   secret store before anyone can reach the service. A setting for the initial
   password may affect only a new database, so change the credential itself on
   existing instances.
2. **Login:** Make single sign-on (SSO) the only way people sign in when the
   software supports it. Adding SSO often leaves password login on; turn that
   off separately. Check who may sign in and what role they get.
3. **Exposure:** Keep the service on a private network unless its users need
   public access; record that reason. Check every hostname, route, and API path,
   not just the UI.
4. **Features:** Turn off what isn't used, starting with anything that runs code
   or calls other systems. Limit outbound network access and the service's own
   permissions to what remains.
5. **Data:** Record what the service stores, who can read it, how long it is
   kept, and whether secrets and personal data are removed first.
6. **Recovery:** Know how to end every session and replace every secret, and
   what stops working when that happens.

## Prove it

Configuration shows intent, not the result. After deployment, with permission to
test the instance, confirm that:

- the default credentials and password login are refused;
- private addresses can't be reached from outside the private network;
- an allowed person can sign in through SSO and others can't.

Report any check that can't run as a gap.

## If a live service already fails

Tell the user first and mark it urgent, even when it doesn't block the change
under review. Don't test further or fix it without approval. Keep the details
out of PRs, issues, and public repositories; suggest the team's private security
channel.
