export class CliError extends Error {
  readonly exitCode: number;

  constructor(message: string, exitCode = 1) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
  }
}

export class UnsupportedOperationError extends CliError {
  constructor(operation: string, reason: string) {
    super(`${operation} is not supported by the cookie backend yet: ${reason}`);
    this.name = "UnsupportedOperationError";
  }
}
