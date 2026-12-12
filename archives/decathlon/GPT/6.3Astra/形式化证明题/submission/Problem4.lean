import Mathlib.Analysis.SpecialFunctions.Log.Basic
import Mathlib.Tactic

open Real Finset

private lemma ent (a b : ℝ) (ha : 0 ≤ a) (hb : a ≤ b) :
    a * log a + b * log b + 2*a*log 2 ≤ (a+b)*log (a+b) := by
  rcases ha.eq_or_lt with h|h
  · simp [← h]
  have b0 : 0 < b := h.trans_le hb
  have s : 0 < a+b := by positivity
  have l := log_le_log (by positivity : 0 < 2*a) (show 2*a ≤ a+b by linarith)
  rw [log_mul (by norm_num) h.ne'] at l
  have m := log_le_sub_one_of_pos (show 0 < 2*b/(a+b) by positivity)
  have n := log_le_sub_one_of_pos (show 0 < b/(a+b) by positivity)
  rw [log_div (by positivity) s.ne', log_mul (by norm_num) b0.ne'] at m
  rw [log_div b0.ne' s.ne'] at n
  have e : a * (2*b/(a+b)-1)+(b-a)*(b/(a+b)-1) = 0 := by field_simp; ring
  linarith only [mul_le_mul_of_nonneg_left l ha, mul_le_mul_of_nonneg_left m ha,
    mul_le_mul_of_nonneg_left n (sub_nonneg.mpr hb), e]

variable {α : Type*} [DecidableEq α]
private lemma edges (s : Finset α) (F : Finset (Finset α))
    (up : ∀ a ∈ F, ∀ x ∈ s, insert x a ∈ F) :
    2 * (∑ a ∈ F, ((s \ a).card : ℝ)) * log 2 ≤ F.card * log F.card := by
  induction s using Finset.induction_on generalizing F with
  | empty =>
    simp only [empty_sdiff, card_empty, Nat.cast_zero, sum_const_zero, mul_zero, zero_mul]
    rcases Nat.eq_zero_or_pos F.card with h|h
    · simp [h]
    exact mul_nonneg (by positivity) (log_nonneg (by exact_mod_cast h))
  | @insert x s hx ih =>
    let A := F.filter fun a => x ∉ a
    let B := F.filter fun a => ¬ x ∉ a
    have ab : A.card + B.card = F.card := card_filter_add_card_filter_not _
    have le : A.card ≤ B.card := by
      apply card_le_card_of_injOn (insert x)
      · intro a ha
        exact mem_filter.mpr ⟨up a (mem_filter.mp ha).1 x (by simp), by simp⟩
      intro a ha b hb eq
      simpa [(mem_filter.mp ha).2, (mem_filter.mp hb).2] using congrArg (fun t => t.erase x) eq
    have l := ih A (by
      intro a ha y hy
      obtain ⟨h1,h2⟩ := mem_filter.mp ha
      exact mem_filter.mpr ⟨up a h1 y (mem_insert_of_mem hy), by
        simp [h2, show x ≠ y from fun h => hx (h.symm ▸ hy)]⟩)
    have r := ih B (by
      intro a ha y hy
      obtain ⟨h1,h2⟩ := mem_filter.mp ha
      exact mem_filter.mpr ⟨up a h1 y (mem_insert_of_mem hy), by simp_all only [not_not, mem_insert]; tauto⟩)
    have e : (∑ a ∈ F, (((insert x s) \ a).card : ℝ)) =
        (∑ a ∈ A, ((s \ a).card : ℝ)) + A.card + ∑ a ∈ B, ((s \ a).card : ℝ) := by
      rw [← sum_filter_add_sum_filter_not F (fun a => x ∉ a)]
      congr 1
      · rw [← show (∑ _a ∈ A, (1 : ℝ)) = A.card by simp, ← sum_add_distrib]
        apply sum_congr rfl
        intro a ha
        have m := (mem_filter.mp ha).2
        rw [show (insert x s) \ a = insert x (s \ a) by ext; simp; grind,
          card_insert_of_notMem (by simp [hx]), Nat.cast_add, Nat.cast_one]
      · apply sum_congr rfl
        intro a ha
        have m := (mem_filter.mp ha).2
        rw [show (insert x s) \ a = s \ a by ext; simp; grind]
    rw [e, ← ab, Nat.cast_add]
    linarith only [l,r, ent A.card B.card (by positivity) (by exact_mod_cast le)]

private lemma rise (A : Finset (Finset α)) (hu : ∀ a ∈ A, ∀ b ∈ A, a ∪ b ∈ A)
    (s : Finset α) : ∃ f : Finset α → Finset α,
    (∀ a ∈ A, a ⊆ f a ∧ f a ⊆ a ∪ s ∧ ∀ b ∈ A, b ⊆ f a → b ⊆ a) ∧
    (∀ y ∈ A.image f, ∀ b ∈ A, y ∪ b ∈ A.image f) ∧
    (∀ y ∈ A.image f, ∀ x ∈ s, insert x y ∈ A.image f) := by
  induction s using Finset.induction_on with
  | empty => exact ⟨id,by simp, by simpa, by simp⟩
  | @insert x s hx ih =>
    obtain ⟨f,hf,hc,hup⟩ := ih
    let F := A.image f
    let g (a : Finset α) := if insert x a ∈ F then a else insert x a
    have plus (a) (ha : a ∈ F) : insert x a ∈ F.image g := by
      by_cases h : insert x a ∈ F
      · exact mem_image.mpr ⟨_,h,by simp [g,h]⟩
      exact mem_image.mpr ⟨a,ha,by simp [g,h]⟩
    have keep (a) (ha : a ∈ F) (hi : insert x a ∈ F) : a ∈ F.image g :=
      mem_image.mpr ⟨a,ha,by simp [g,hi]⟩
    have stable (b) (hb : ∀ y ∈ F, y ∪ b ∈ F) :
        ∀ y ∈ F.image g, y ∪ b ∈ F.image g := by
      intro y hy
      obtain ⟨a,ha,rfl⟩ := mem_image.mp hy
      unfold g at *
      split
      · apply keep _ (hb a ha)
        rw [← insert_union]
        exact hb _ (by assumption)
      · rw [insert_union]; exact plus _ (hb a ha)
    refine ⟨g ∘ f, ?_, ?_, ?_⟩
    · intro a ha
      have fa : f a ∈ F := mem_image_of_mem _ ha
      obtain ⟨l,r,m⟩ := hf a ha
      simp only [Function.comp_apply,g]
      split
      · exact ⟨l, r.trans (union_subset_union (Subset.refl _) (subset_insert _ _)),m⟩
      next hn =>
        refine ⟨l.trans (subset_insert _ _), by rw [union_insert]; exact insert_subset_insert _ r, ?_⟩
        intro b hb h
        apply m b hb
        by_cases k : x ∈ b
        · have eq : f a ∪ b = insert x (f a) := Subset.antisymm
            (union_subset (subset_insert _ _) h) (insert_subset (mem_union_right _ k) subset_union_left)
          exact (hn (eq ▸ hc _ fa b hb)).elim
        intro y hy
        exact (mem_insert.mp (h hy)).resolve_left (by rintro rfl; contradiction)
    · rw [← image_image]
      exact fun y hy b hb => stable b (fun z hz => hc z hz b hb) _ hy
    · rw [← image_image]
      intro y hy z hz
      rcases mem_insert.mp hz with rfl|hz
      · obtain ⟨a,ha,rfl⟩ := mem_image.mp hy
        change insert z (g a) ∈ F.image g
        unfold g; split <;> simpa only [insert_idem] using plus a ha
      · simpa only [union_singleton] using stable {z} (by simpa using (show ∀ a ∈ F, insert z a ∈ F from
          fun a ha => hup a ha z hz)) y hy


set_option maxHeartbeats 800000 in
theorem problem4 {α : Type*} [DecidableEq α]
    (A : Finset (Finset α)) (hA : A.Nonempty)
    (hunion : ∀ a ∈ A, ∀ b ∈ A, a ∪ b ∈ A) :
    A.card ^ A.card ≤ 2 ^ (2 * ∑ a ∈ A, a.card) := by
  let s := A.biUnion id
  obtain ⟨f,H,_,up⟩ := rise A hunion s
  have sub (a) (ha : a ∈ A) : f a ⊆ s := by
    apply (H a ha).2.1.trans
    exact union_subset (fun x hx => mem_biUnion.mpr ⟨a,ha,hx⟩) (Subset.refl _)
  have anti (a) (ha : a ∈ A) (b) (hb : b ∈ A) (ab : a ⊆ f b) (ba : b ⊆ f a) : a = b :=
    Subset.antisymm ((H b hb).2.2 a ha ab) ((H a ha).2.2 b hb ba)
  have inj : Set.InjOn f ↑A := by
    intro a ha b hb e
    exact anti a ha b hb (e ▸ (H a ha).1) (e.symm ▸ (H b hb).1)
  have ed := edges s _ up
  rw [card_image_of_injOn inj, sum_image inj] at ed
  let d (a) := (f a \ a).card
  let I (a) := (f a \ a).powerset.image fun b => a ∪ b
  have mem (a y) (h : y ∈ I a) (ha : a ∈ A) : a ⊆ y ∧ y ⊆ f a := by
    obtain ⟨b,hb,rfl⟩ := mem_image.mp h
    exact ⟨subset_union_left, union_subset (H a ha).1 ((mem_powerset.mp hb).trans sdiff_subset)⟩
  have dis : (↑A : Set (Finset α)).PairwiseDisjoint I := by
    intro a ha b hb ne
    apply disjoint_left.mpr
    intro y ya yb
    obtain ⟨l,r⟩ := mem a y ya ha
    obtain ⟨l',r'⟩ := mem b y yb hb
    exact ne (anti a ha b hb (l.trans r') (l'.trans r))
  have cardI (a) : (I a).card = 2 ^ d a := by
    unfold I d
    rw [card_image_of_injOn,card_powerset]
    intro u hu v hv eq
    have back (b) (h : b ∈ (f a \ a).powerset) : (a ∪ b) \ a = b := by
      ext x
      simp only [mem_sdiff, mem_union]
      exact ⟨fun ⟨k,n⟩ => k.resolve_left n,fun k => ⟨.inr k,(mem_sdiff.mp (mem_powerset.mp h k)).2⟩⟩
    change a ∪ u = a ∪ v at eq
    rw [← back u hu, eq, back v hv]
  have cap : (∑ a ∈ A, (2 : ℝ)^d a) ≤ 2^s.card := by
    have subI : A.biUnion I ⊆ s.powerset := by
      intro y hy
      obtain ⟨a,ha,h⟩ := mem_biUnion.mp hy
      exact mem_powerset.mpr ((mem a y h ha).2.trans (sub a ha))
    have c := card_le_card subI
    rw [card_biUnion dis,card_powerset] at c
    simp_rw [cardI] at c
    exact_mod_cast c
  have ap : (0:ℝ) < A.card := by exact_mod_cast card_pos.mpr hA
  have aux (a) (ha : a ∈ A) :
      log A.card - ((a.card:ℝ) + (s \ f a).card) * log 2 ≤
        A.card * 2^d a / (2:ℝ)^s.card - 1 := by
    have h := log_le_sub_one_of_pos (show 0 < A.card * 2^d a / (2:ℝ)^s.card by positivity)
    rw [log_div (by positivity) (by positivity), log_mul ap.ne' (by positivity), log_pow, log_pow] at h
    have e : (d a : ℝ) + a.card + (s \ f a).card = s.card := by
      unfold d
      exact_mod_cast (show (f a \ a).card + a.card + (s \ f a).card = s.card by
        rw [card_sdiff_of_subset (H a ha).1, card_sdiff_of_subset (sub a ha)]
        have := card_le_card (H a ha).1
        have := card_le_card (sub a ha)
        omega)
    linarith only [h, congrArg (fun t => t * log 2) e]
  have l := sum_le_sum aux
  rw [sum_sub_distrib, sum_const, nsmul_eq_mul, ← sum_mul, sum_add_distrib,
    sum_sub_distrib, ← sum_div, ← mul_sum, sum_const, nsmul_eq_mul, mul_one] at l
  have u := (div_le_iff₀ (show 0 < (2:ℝ)^s.card by positivity)).mpr
    (mul_le_mul_of_nonneg_left cap ap.le)
  suffices (A.card:ℝ)^A.card ≤ (2:ℝ)^(2 * ∑ a ∈ A, a.card) by exact_mod_cast this
  rw [← log_le_log_iff (by positivity) (by positivity), log_pow, log_pow, Nat.cast_mul,
    Nat.cast_ofNat, Nat.cast_sum]
  linarith only [ed,l,u]

#print axioms problem4