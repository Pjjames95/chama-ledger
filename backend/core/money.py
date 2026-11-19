"""
Money convention: all amounts stored as integer minor units (KES cents).
No floats. No DecimalField for money anywhere in this project.
"""


def to_minor_units(amount_str: str) -> int:
    """Convert '1,250.00' -> 125000. Raises ValueError on bad input."""
    cleaned = amount_str.replace(",", "").strip()
    if not cleaned:
        raise ValueError("Amount cannot be empty.")
    try:
        # Use string parsing to avoid float rounding
        if "." in cleaned:
            whole, frac = cleaned.split(".", 1)
            frac = (frac + "00")[:2]
        else:
            whole, frac = cleaned, "00"
        return int(whole) * 100 + int(frac)
    except (ValueError, TypeError):
        raise ValueError(f"Invalid amount: {amount_str}")


def to_display_string(minor_units: int) -> str:
    """125000 -> '1,250.00'"""
    sign = "-" if minor_units < 0 else ""
    abs_val = abs(minor_units)
    whole = abs_val // 100
    frac = abs_val % 100
    return f"{sign}{whole:,}.{frac:02d}"