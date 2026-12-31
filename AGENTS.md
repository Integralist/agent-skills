## Verification

Run `make check-skills` before any commit.

## Domain Language

Canonical domain terms and their relationships live in `GLOSSARY.md`. Consult
it before introducing or reusing terminology.

## Skill Reference

When creating a skill, add it to the skill reference in `README.md`.

## Cross-Repo Generality

Skills under `.agents/skills/` install globally across unrelated repositories.
Do not hardcode an inspiring repo's Make target names, script names, variable
names, or domain phrasing into global skills or shared references—instruct
agents to inspect each repo's own targets and config instead, and label any
illustrative example as an example (`such as ...`). Concrete starter target
names belong only in explicit templates (for example, `*-TEMPLATE.md`).

## Model Configuration

- Route Claude Code through the company Anthropic account; use Anthropic model
  IDs in `.claude/settings.json.tmpl`, not Bedrock ARNs.
- Route Pi and OpenCode Claude models through Amazon Bedrock using the AWS SSO
  `bedrock` profile. Do not reuse Claude Code subscription credentials in
  other harnesses.
- In OpenCode, use the Bedrock profile ID with the `amazon-bedrock/` provider
  prefix. In Pi, add provider-prefixed Bedrock IDs to `enabledModels`.
- When changing a model, update each harness's defaults, model catalog,
  allowlist, and favorites as applicable. Verify the provider-specific ID and
  model limits.
- If a harness does not supply pricing metadata, update its repo-owned model
  registry (for example, `.pi/agent/models.json`). Verify input/output and
  applicable cache or tiered rates against current provider pricing; keep the
  registry's units and never carry rates over from an older model without
  confirmation.
