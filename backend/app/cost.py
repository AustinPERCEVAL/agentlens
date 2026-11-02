
# USD per 1 million tokens: (input, output).
# PLACEHOLDER NUMBERS. Replace with real Gemini prices.

PRICES = {
    "default": (0.30, 2.50),
}


def compute_cost(model, input_tokens: int, output_tokens: int) -> float:
    price_in, price_out = PRICES.get(model or "", PRICES["default"])

    return (
        input_tokens * price_in + output_tokens * price_out
    ) / 1_000_000
