function GestureCard({ gesture, isActive, onSelect }) {
  return (
    <button
      type="button"
      className={`gesture-card gesture-card--${gesture.accent} ${
        isActive ? "is-active" : ""
      }`}
      onClick={() => onSelect(gesture)}
      aria-pressed={isActive}
    >
      <div className="gesture-card-top">
        <span className="gesture-card-icon" aria-hidden="true">
          {gesture.icon}
        </span>
        <span className="gesture-category">{gesture.category}</span>
      </div>

      <div className="gesture-card-body">
        <strong>{gesture.label}</strong>
        <span className="gesture-phrase">{gesture.phrase}</span>
      </div>

      <div className="gesture-card-footer">
        <span className="gesture-chip">{gesture.sensoryHint}</span>
        <span className={`urgency-dot urgency-dot--${gesture.urgency}`}>
          {gesture.urgency}
        </span>
      </div>
    </button>
  );
}

export default GestureCard;
