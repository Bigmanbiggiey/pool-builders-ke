"""What each pool type suits and what to decide, for its page. General advice about the kind of pool,
never a claim about SPBK (no prices, durations or counts: those come from Studio once confirmed).
`design` opens the designer set up for the type; None where the designer doesn't fit (renovation)."""

GUIDES = {
    "family-pool": {
        "best_for": "Homes with children",
        "suits": [
            "Homes with children: a shallow end to stand in and a deeper end to swim.",
            "Gardens with room for a deck and loungers around the water.",
        ],
        "decide": [
            "Where the shallow end goes. Near the house, so you can see the children from inside.",
            "Steps across one end rather than a ladder, so everyone can get in and out easily.",
            "A fence or a cover if small children live in or visit the home.",
        ],
        "design": "shape=rectangle&size=family&x=steps,deck&d=slope-1-1.8",
    },
    "infinity-pool": {
        "best_for": "Sites with a view",
        "suits": [
            "Sites with a view or a slope, where the water seems to run into the horizon.",
            "Holiday homes and hotels, where the view is what the space is about.",
        ],
        "decide": [
            "Which way the edge faces. It follows the view, so it is set on the site visit.",
            "The catch basin. Water runs over the edge into a basin below, which needs its own space and plumbing.",
            "The overflow wall. It is seen from below, so its finish matters as much as the pool's.",
        ],
        "design": "shape=infinity&size=large&x=steps,deck,lights",
    },
    "plunge-pool": {
        "best_for": "Small gardens",
        "suits": [
            "Small gardens, courtyards and townhouses.",
            "Cooling off and relaxing rather than swimming lengths.",
        ],
        "decide": [
            "Lights and a jacuzzi corner. In a small pool they change the whole feel of the space.",
            "Access. Small gardens can be tight for machines, so the way in is checked on the site visit.",
        ],
        "design": "shape=rectangle&size=plunge&x=steps,lights",
    },
    "hotel-and-commercial-pool": {
        "best_for": "Many swimmers a day",
        "suits": [
            "Hotels, resorts, apartments, schools and clubs.",
            "Pools that many people use every day.",
        ],
        "decide": [
            "Filtration and pumps sized for the number of swimmers, not just the volume of water.",
            "Depth markings, non-slip edges and wide steps for guests.",
            "Where the plant room goes: out of earshot, with easy access for maintenance.",
        ],
        "design": "u=hotel&shape=rectangle&size=large&x=steps,deck,lights",
    },
    "jacuzzi": {
        "best_for": "Warm water in a small space",
        "suits": [
            "On its own, or built into the corner of a new pool.",
            "Spaces where a full pool won't fit.",
        ],
        "decide": [
            "Built in or standing alone, decided together with the pool design.",
            "Power near the spot for the jets, the pump and the heating.",
        ],
        "design": "shape=rectangle&size=plunge&x=jacuzzi,lights",
    },
    "renovation": {
        "best_for": "Tired or leaking pools",
        "suits": [
            "Pools with cracked plaster, loose tiles or water that won't stay clear.",
            "Older pools that need new filtration, plumbing or lighting.",
        ],
        "decide": [
            "Re-plastering and re-tiling. The pool is drained for both.",
            "Photos first. Pictures of the pool and the pump room on WhatsApp show what to look at on the site visit.",
        ],
        "design": None,
    },
}


def guide_for(slug: str) -> dict | None:
    return GUIDES.get(slug)
