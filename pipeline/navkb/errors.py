"""Errors that stop the pipeline before the validator can run (bad cell, malformed seed)."""


class PipelineError(ValueError):
    """An input cannot be turned into a well-formed row. `row_id` names the faulty row when known."""

    def __init__(self, message: str, row_id: str = "pipeline") -> None:
        super().__init__(message)
        self.row_id = row_id
