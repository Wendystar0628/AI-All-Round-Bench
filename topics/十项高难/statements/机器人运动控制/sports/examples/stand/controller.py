"""Minimal stationary example. No locomotion or course strategy."""


def reset(event, course):
    global target, feedforward
    target = list(course["base_state"]["target"])
    feedforward = list(course["base_state"].get("feedforward", [0.] * 43))


def step(observation):
    return {"target": target, "feedforward": feedforward}
