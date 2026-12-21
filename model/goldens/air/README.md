# AIR fixtures

Fixtures for `model/src/air-formula.ts`, run by `model/src/air-goldens.test.ts`. They are not read by `goldens.test.ts`
(that runner reads the top level only) and do not count toward its publication gate: AIR's formula is a recommendation,
not a figure any agency published for a district.

- `exhibit-11.yaml` reproduces the report's worked example ($10,622,833) with the example's own weights.
- `exhibit-3-hand-worked.yaml` is the same district under Exhibit 3's weights; the report prints no total for it.
