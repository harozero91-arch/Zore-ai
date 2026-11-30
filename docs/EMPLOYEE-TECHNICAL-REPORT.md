# ZORE AI Employee Technical Report Contract

Every employee stage must create a machine-readable JSON report with schema version
`zore.employee-work-report.v1`. The worker stores this report in `office_reports.kind='technical'`
and passes it verbatim to the next employee. The Virtual Office displays the JSON and offers
a copy action.

Required fields:
- `schema_version`: exact schema identifier.
- `task`: task id, title, version, and stage order (added by the worker).
- `employee`: employee index, name, and role (added by the worker).
- `status`: `completed`, `partial`, or `blocked`.
- `objective`: stage objective.
- `inputs_read[]`: previous report/file references and how they were used.
- `steps[]`: action, result, and evidence.
- `source_files[]`: relative path, language, purpose, and verification status.
- `source_code[]`: code-file references and bounded text excerpts (added by worker).
- `commands[]`: commands actually run and their result; never invent commands.
- `tests[]`: `passed`, `failed`, or `not_run` with evidence.
- `decisions[]`: technical or creative decisions and reasons.
- `issues[]`: issue, severity, and resolution.
- `handoff`: next employee, next action, and warnings.
- `confidence`: `high`, `medium`, or `low`.

The report is a handoff record, not proof that a build or test passed. QA must independently
verify claims against artifacts, logs, and test results. Executable code is never run merely
because it appears in a report; it must pass the existing security and review gates.
