/- Experimental specification only; not linked to the running Guardian. -/
structure Proposal where
  ownsTarget : Bool
  protectedTarget : Bool
  independentReviewer : Bool
  humanApproval : Bool
  witnessVerified : Bool
  deriving DecidableEq

def admissible (p : Proposal) : Prop :=
  p.ownsTarget = true ∧ p.protectedTarget = false ∧
  p.independentReviewer = true ∧ p.humanApproval = true ∧
  p.witnessVerified = true

theorem protected_denied (p : Proposal) (h : p.protectedTarget = true) :
    ¬ admissible p := by
  intro a
  have impossible := a.2.1
  rw [h] at impossible
  contradiction

theorem independent_review_required (p : Proposal) (h : admissible p) :
    p.independentReviewer = true := h.2.2.1

theorem human_approval_required (p : Proposal) (h : admissible p) :
    p.humanApproval = true := h.2.2.2.1

theorem witness_required (p : Proposal) (h : admissible p) :
    p.witnessVerified = true := h.2.2.2.2

theorem ownership_required (p : Proposal) (h : admissible p) :
    p.ownsTarget = true := h.1
