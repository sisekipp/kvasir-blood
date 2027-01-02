"""What `persist_bench` says while it works, for `kill.py` and `crash.py`."""


def said(text):
    """What was there at the beginning, the last payment of each account that was safe, and the view."""
    has, safe, view = {}, {}, None
    for line in text.split("\n")[:-1]:  # The last line may be cut.
        match line.split():
            case ["has", who, n, cents]: has[who] = (int(n), int(cents))
            case ["safe", who, n]: safe[who] = int(n)
            case ["view", n, cents]: view = (int(n), int(cents))
            case _: return None  # The store was still locked by the one before.
    return has, safe, view
