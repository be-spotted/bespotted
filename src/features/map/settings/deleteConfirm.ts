const normalized = (value: string) => value.trim().replace(/^@/, "").toLowerCase();

// Account deletion asks for the @handle typed out; the @, case and outer
// spaces do not matter.
export const handleConfirms = (typed: string, handle: string) => normalized(typed) === normalized(handle);
