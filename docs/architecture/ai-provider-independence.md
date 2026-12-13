# AI provider independence

## Goal

A host application can change AI vendors or models without changing canvas-core, the saved design format, or the editor's manual editing behavior.

## Boundary

- `ai-core` owns provider-neutral task contracts, capability names, normalized errors, request cancellation, orchestration and routing policy.
- Each `ai-provider-*` package owns vendor-specific SDK/HTTP formats, model identifiers, authentication mapping and response parsing.
- The host application owns secrets, provider configuration, budgets, account-level quotas and policy.
- `canvas-core` has no AI dependency and exposes deterministic commands.
- `editor-react` can expose AI affordances but depends only on provider-neutral interfaces or injected callbacks.

## Capabilities, not vendor names

A provider adapter declares capabilities such as text generation, structured output, tool/function calling, image generation, image understanding and streaming. Capabilities are checked per selected model. Do not assume every model from a provider supports every capability.

## Normalized request and result

Requests should describe a task, constraints, context and requested output schema without embedding vendor-specific request objects. Results should contain typed content/action proposals, usage metadata when available, normalized provider/model identifiers, and warnings. Vendor raw responses may be exposed only through an explicitly optional diagnostic field, never as a required cross-package contract.

## Routing and fallback

The host may configure a preferred provider/model, ordered fallback candidates, task-specific routing, maximum spend/usage and retry policy. Fallback is allowed only when the next provider supports the requested capability and policy permits it. Do not automatically retry non-idempotent side effects. Provider rate limits, authentication errors, content-policy refusals, timeouts and malformed responses must remain distinguishable.

## Safety and correctness

Provider output is untrusted. Parse against schemas, enforce allowed operations and resource limits, validate referenced assets and geometry, then apply accepted changes through the same canvas-core command/transaction path as manual edits. AI must never replace the entire persisted document or mutate the engine store directly.

## Key rotation and quota exhaustion

Credentials are injected by the host at runtime and are never stored in design documents or browser bundles. A host can rotate keys or switch providers without migrating documents. Quota exhaustion should produce a normalized retryable/rate-limit error; configured fallback may be attempted according to host policy.

## Testing

Every adapter must pass the same contract test suite using mocked HTTP/SDK boundaries. Tests must cover supported/unsupported capabilities, cancellation, timeout, rate limits, malformed output, normalized errors and no partial document mutation. A mock provider is required for deterministic playground and CI tests.
