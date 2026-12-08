// @mt/pay-rules is not yet a dependency of @mt/paytrail (its package.json is owned by another agent).
// This shim imports the package source by path. Replace with `export * from "@mt/pay-rules"` once the dependency is added.
export * from "../../../../packages/pay-rules/src/index.ts";
