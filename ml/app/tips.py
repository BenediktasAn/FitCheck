import random

from .schemas import ChatRequest, WellnessContext

SLOUCH_TIPS = [
    "You've been leaning in close to the screen. Sit back so your back touches the chair, and keep the monitor about an arm's length away.",
    "Try raising your screen so the top edge is at eye level. It makes leaning forward much less tempting.",
    "Roll your shoulders back and down a few times, then tuck your chin slightly.",
    "If text feels small, zoom in (Ctrl and +) rather than leaning closer to the screen.",
]

BREAK_TIPS = [
    "Time for a short break. Stand up, stretch your arms overhead and take a few slow breaths.",
    "Step away for a few minutes. A short walk, even to refill your water, helps your back and your focus.",
    "Try the 20-20-20 rule: every 20 minutes, look at something 20 feet away for 20 seconds.",
    "Do a quick stretch: interlace your fingers, push your palms forward and round your upper back for 15 seconds.",
]

HYDRATION_TIPS = [
    "You haven't logged any water yet today. Keeping a glass on your desk makes it easy to sip regularly.",
    "A glass of water now can help with tiredness and headaches from long screen sessions.",
]

LOW_MOOD_TIPS = [
    "It sounds like today is a bit tough. A few minutes outside or a short chat with a friend can make a real difference.",
    "When your mood dips, try a short reset: stand up, take five slow breaths and write down one small thing you can finish next.",
    "Be kind to yourself today. Break your work into smaller steps and take a moment after finishing each one.",
]

GOOD_MOOD_TIPS = [
    "You're in a good place today. Use the energy well and still remember to take regular breaks.",
    "Good to hear you're feeling well. A quick stretch now will help you keep that energy going.",
]

GENERAL_TIPS = [
    "Keep your feet flat on the floor and your knees at about hip height for a more comfortable posture.",
    "Blink often and look into the distance now and then to rest your eyes.",
    "Changing position regularly is better than holding one 'perfect' posture for hours.",
]

KEYWORDS = {
    "back": "For back pain, sit all the way back in your chair, use a cushion for lower-back support and stand up at least every 30 to 45 minutes. If the pain lasts or is severe, please see a health professional.",
    "neck": "For neck strain, bring the screen up to eye level, keep it about an arm's length away and gently tilt your ear toward each shoulder for 15 seconds.",
    "eye": "For tired eyes, follow the 20-20-20 rule, lower your screen brightness to match the room and remember to blink.",
    "tired": "Feeling tired often means you need a short break, some water or daylight. Try a five-minute walk and a glass of water.",
    "stress": "When you're stressed, try box breathing: breathe in for 4 seconds, hold for 4, breathe out for 4 and hold for 4. Repeat four times.",
    "sleep": "Good sleep starts during the day. Get some daylight, cut down on caffeine after lunch and put screens away 30 to 60 minutes before bed.",
    "water": "Most adults do well with regular sips through the day. Log a glass in FitCheck each time to build your hydration streak.",
    "numb": "Numbness from sitting often eases when you change position. Stand up, move your legs and avoid crossing them for long periods. If it continues, check with a doctor.",
}

CRISIS_WORDS = ("suicide", "kill myself", "self harm", "self-harm", "end my life", "hurt myself")

CRISIS_REPLY = (
    "I'm really sorry you're feeling this way. You don't have to go through it alone. "
    "Please reach out to someone you trust, or contact your local emergency number or a crisis line right now. "
    "In Korea you can call 109 (suicide prevention) at any time; elsewhere, your local emergency services can help."
)


def is_crisis(text: str | None) -> bool:
    if not text:
        return False
    lower = text.lower()
    return any(word in lower for word in CRISIS_WORDS)


def context_tip(ctx: WellnessContext, reason: str | None, rng: random.Random) -> str:
    if reason == "slouch" or ctx.slouch_events_last_hour >= 3:
        return rng.choice(SLOUCH_TIPS)
    if reason == "break" or ctx.continuous_minutes_hint >= ctx.work_minutes_setting:
        return rng.choice(BREAK_TIPS)
    if ctx.mood_score is not None and ctx.mood_score <= 2:
        return rng.choice(LOW_MOOD_TIPS)
    if ctx.hydration_today == 0 and ctx.session_minutes >= 30:
        return rng.choice(HYDRATION_TIPS)
    if ctx.mood_score is not None and ctx.mood_score >= 4:
        return rng.choice(GOOD_MOOD_TIPS)
    return rng.choice(GENERAL_TIPS)


def rule_based_reply(req: ChatRequest, rng: random.Random | None = None) -> str:
    rng = rng or random.Random()
    ctx = req.context
    if req.mode == "tip":
        return context_tip(ctx, req.reason, rng)
    text = (req.message or "").lower()
    if is_crisis(text):
        return CRISIS_REPLY
    for key, answer in KEYWORDS.items():
        if key in text:
            return answer
    if any(greet in text.split() for greet in ("hi", "hello", "hey")):
        if not ctx.session_active:
            status = "You don't have an active work session right now"
        elif ctx.session_minutes < 1:
            status = "Your work session has just started"
        else:
            status = f"You've been working for {ctx.session_minutes} minutes"
        return f"Hi {ctx.display_name}! {status}. Here's a tip: {context_tip(ctx, None, rng)}"
    return context_tip(ctx, None, rng)


def build_system_prompt(ctx: WellnessContext) -> str:
    mood = f"{ctx.mood_score}/5 ({ctx.mood_age_minutes} minutes ago)" if ctx.mood_score is not None else "not logged recently"
    if ctx.session_active:
        session_line = (
            f"Current work session: active, {ctx.session_minutes} active minutes, about {ctx.continuous_minutes_hint} minutes "
            f"since the last break (break target every {ctx.work_minutes_setting} minutes)"
        )
    else:
        session_line = "Current work session: none running"
    return (
        "You are FitCheck, a friendly wellness assistant for people who sit at a desk for long hours. "
        "Give short, practical, encouraging advice (at most 3 sentences) about posture, breaks, hydration, eye strain and mood. "
        "Use plain, clear language. Do not diagnose medical conditions; suggest seeing a professional for persistent pain or distress. "
        "If the user mentions self-harm, respond with empathy and encourage them to contact local emergency services or a crisis line.\n\n"
        f"User name: {ctx.display_name}\n"
        f"Latest mood: {mood}\n"
        f"{session_line}\n"
        f"Slouch alerts in the last hour: {ctx.slouch_events_last_hour}; slouching today: {ctx.slouch_minutes_today} minutes\n"
        f"Today: {ctx.breaks_today} breaks, {ctx.hydration_today} water check-ins, {ctx.standing_today} standing intervals"
    )


def tip_instruction(reason: str | None) -> str:
    if reason == "slouch":
        return "I keep sitting too close to the screen. Give me one quick posture tip."
    if reason == "break":
        return "My break reminder just went off. Suggest one quick thing to do on this break."
    if reason == "mood":
        return "I just logged a low mood. Give me one short, kind suggestion for the next few minutes."
    return "Give me one wellness tip that fits how I'm doing right now."
