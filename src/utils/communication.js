import { quickQuestions } from "../data/gestureLibrary";

export function inferUrgencyFromOcrText(text) {
  const normalized = text.toLowerCase();

  if (
    /\b(help|emergency|pain|hurt|911|ambulance|doctor|urgent|sos|can't breathe|cannot breathe)\b/.test(
      normalized
    )
  ) {
    return "high";
  }

  return "medium";
}

export function buildFeedback(log, currentGesture) {
  if (!currentGesture) {
    return {
      title: "Waiting for input",
      summary:
        "Use the camera hand tracker, tap a card, or scan text. Every signal becomes speech with calm caregiver guidance.",
      actions: [
        "Start with a bold card like yes, no, help, or water.",
        "Keep choices visible, simple, and easy to repeat.",
      ],
      tone: "neutral",
    };
  }

  if (currentGesture.source === "ocr") {
    return buildOcrFeedback(log, currentGesture);
  }

  const repeatedSignal =
    log.filter((entry) => entry.id === currentGesture.id).length >= 2;
  const isUrgent = currentGesture.urgency === "high";

  if (isUrgent && repeatedSignal) {
    return {
      title: "Escalate support",
      summary: `The ${currentGesture.label.toLowerCase()} request has been repeated. Treat it as urgent and confirm comfort right away.`,
      actions: [
        "Notify a caregiver or family member now.",
        "Ask one short follow-up question and wait for a yes or no response.",
        "Keep spoken feedback calm, literal, and clear.",
      ],
      tone: "critical",
    };
  }

  if (isUrgent) {
    return {
      title: "Priority gesture detected",
      summary: `${currentGesture.label} is a high-priority request. Say the phrase out loud and stay nearby for a response.`,
      actions: [
        "Repeat the translated phrase through the speaker.",
        `Try asking: "${quickQuestions[1]}"`,
        "Log the time if this may need medical follow-up.",
      ],
      tone: "warning",
    };
  }

  if (repeatedSignal) {
    return {
      title: "Repeated need",
      summary: `The user has asked for ${currentGesture.label.toLowerCase()} more than once. The first response may not have solved the need.`,
      actions: [
        "Verify the request was completed.",
        "Offer a simple yes or no confirmation.",
      ],
      tone: "warning",
    };
  }

  const viaCamera = currentGesture.source === "camera";

  return {
    title: "Communication captured",
    summary: `${currentGesture.label} was translated successfully.${viaCamera ? " If the match looks uncertain, verify with a card tap or OCR." : ""}`,
    actions: [
      `Model the gesture again: ${currentGesture.cue}`,
      `Suggested follow-up: "${quickQuestions[0]}"`,
    ],
    tone: "positive",
  };
}

function buildOcrFeedback(log, currentGesture) {
  const phrase = currentGesture.phrase || "";
  const repeatedText =
    log.filter(
      (entry) => entry.source === "ocr" && entry.phrase === currentGesture.phrase
    ).length >= 2;
  const isUrgent = currentGesture.urgency === "high";

  if (isUrgent && repeatedText) {
    return {
      title: "Escalate: urgent written message repeated",
      summary: `The same urgent text was scanned again: "${truncate(phrase, 120)}". Treat it as high priority and verify immediately.`,
      actions: [
        "Get a caregiver or clinician involved now.",
        "Read the text back and ask for a clear yes or no confirmation.",
        "Check the original board or printout if OCR may have misread it.",
      ],
      tone: "critical",
    };
  }

  if (isUrgent) {
    return {
      title: "Urgent text detected",
      summary: `Scanned text suggests urgency: "${truncate(phrase, 120)}". Respond out loud and stay with the user.`,
      actions: [
        "Speak the message clearly through the device speaker.",
        `Ask: "${quickQuestions[1]}"`,
        "Offer to scan again if any word looks incorrect.",
      ],
      tone: "warning",
    };
  }

  if (repeatedText) {
    return {
      title: "Same written phrase scanned again",
      summary: `The user may be emphasizing this text: "${truncate(phrase, 100)}".`,
      actions: [
        "Confirm you understood and whether the need was met.",
        "Adjust lighting or distance if the text was hard to read.",
      ],
      tone: "warning",
    };
  }

  return {
    title: "Written text recognized",
    summary: `OCR read: "${truncate(phrase, 140)}". Confirm with the user before acting because printed or stylized text can be misread.`,
    actions: [
      "Read the phrase aloud calmly and watch for agreement.",
      "Use gesture cards alongside OCR when spelling is unclear.",
      `Optional follow-up: "${quickQuestions[0]}"`,
    ],
    tone: "positive",
  };
}

export function buildSessionEvent(gesture) {
  return {
    ...gesture,
    timestamp: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}

function truncate(text, maxLength) {
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}
