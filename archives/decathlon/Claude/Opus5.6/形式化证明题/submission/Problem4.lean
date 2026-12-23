import Mathlib.Tactic
import Mathlib.Analysis.SpecialFunctions.Log.Base
import Mathlib.Analysis.SpecialFunctions.Log.NegMulLog
import Mathlib.Analysis.Convex.SpecificFunctions.Basic
import Mathlib.Data.Finset.Lattice.Basic
import Mathlib.Data.Finset.Interval


namespace P4
open Finset

variable {α : Type*} [DecidableEq α]

/-- up-compression in direction `i` -/
def up (A : Finset (Finset α)) (i : α) (a : Finset α) : Finset α :=
  if insert i a ∈ A then a else insert i a

lemma sub_up (A : Finset (Finset α)) (i : α) (a : Finset α) : a ⊆ up A i a := by
  unfold up; split_ifs
  · exact Subset.refl _
  · exact subset_insert _ _

lemma up_sub (A : Finset (Finset α)) (i : α) (a : Finset α) : up A i a ⊆ insert i a := by
  unfold up; split_ifs
  · exact subset_insert _ _
  · exact Subset.refl _

lemma up_of_mem {A : Finset (Finset α)} {i : α} {a : Finset α} (ha : a ∈ A) (hi : i ∈ a) :
    up A i a = a := by
  unfold up; rw [insert_eq_of_mem hi, if_pos ha]

lemma mem_up_of_insert {A : Finset (Finset α)} {i : α} {a : Finset α} (ha : a ∈ A) :
    insert i a ∈ A.image (up A i) := by
  by_cases h : insert i a ∈ A
  · exact mem_image.2 ⟨_, h, up_of_mem h (mem_insert_self _ _)⟩
  · exact mem_image.2 ⟨a, ha, by unfold up; rw [if_neg h]⟩

lemma mem_up_of_both {A : Finset (Finset α)} {i : α} {a : Finset α} (ha : a ∈ A)
    (h : insert i a ∈ A) : a ∈ A.image (up A i) :=
  mem_image.2 ⟨a, ha, by unfold up; rw [if_pos h]⟩

lemma up_union {A : Finset (Finset α)} (i : α) (hA : ∀ a ∈ A, ∀ b ∈ A, a ∪ b ∈ A) :
    ∀ a ∈ A.image (up A i), ∀ b ∈ A.image (up A i), a ∪ b ∈ A.image (up A i) := by
  intro a' ha' b' hb'
  obtain ⟨a, ha, rfl⟩ := mem_image.1 ha'
  obtain ⟨b, hb, rfl⟩ := mem_image.1 hb'
  by_cases h1 : insert i a ∈ A <;> by_cases h2 : insert i b ∈ A
  · have e1 : up A i a = a := if_pos h1
    have e2 : up A i b = b := if_pos h2
    rw [e1, e2]
    refine mem_up_of_both (hA a ha b hb) ?_
    rw [← insert_union]; exact hA _ h1 _ hb
  · have e1 : up A i a = a := if_pos h1
    have e2 : up A i b = insert i b := if_neg h2
    rw [e1, e2, union_insert]; exact mem_up_of_insert (hA a ha b hb)
  · have e1 : up A i a = insert i a := if_neg h1
    have e2 : up A i b = b := if_pos h2
    rw [e1, e2, insert_union]; exact mem_up_of_insert (hA a ha b hb)
  · have e1 : up A i a = insert i a := if_neg h1
    have e2 : up A i b = insert i b := if_neg h2
    rw [e1, e2, insert_union, union_insert, insert_idem]; exact mem_up_of_insert (hA a ha b hb)

lemma up_closed {A : Finset (Finset α)} (i s : α) (hA : ∀ a ∈ A, insert s a ∈ A) :
    ∀ a ∈ A.image (up A i), insert s a ∈ A.image (up A i) := by
  intro a' ha'
  obtain ⟨a, ha, rfl⟩ := mem_image.1 ha'
  by_cases h1 : insert i a ∈ A
  · have e1 : up A i a = a := if_pos h1
    rw [e1]
    refine mem_up_of_both (hA a ha) ?_
    rw [Finset.insert_comm]; exact hA _ h1
  · have e1 : up A i a = insert i a := if_neg h1
    rw [e1, Finset.insert_comm]; exact mem_up_of_insert (hA a ha)

lemma exists_g (T : Finset α) : ∀ A : Finset (Finset α), (∀ a ∈ A, ∀ b ∈ A, a ∪ b ∈ A) →
    ∃ g : Finset α → Finset α, (∀ a ∈ A, a ⊆ g a) ∧ (∀ a ∈ A, g a ⊆ a ∪ T) ∧
      (∀ a ∈ A, ∀ b ∈ A, a ≠ b → a ∪ b ⊆ g a → a ∪ b ⊆ g b → False) ∧
      (∀ t ∈ T, ∀ a ∈ A, insert t (g a) ∈ A.image g) ∧
      (∀ s, (∀ a ∈ A, insert s a ∈ A) → ∀ a ∈ A, insert s (g a) ∈ A.image g) := by
  induction T using Finset.induction_on with
  | empty =>
    intro A hA
    refine ⟨id, fun a _ => Subset.refl _, fun a _ => by simp, ?_, by simp, ?_⟩
    · intro a _ b _ hab h1 h2
      exact hab (Subset.antisymm (subset_union_left.trans h2) (subset_union_right.trans h1))
    · intro s hs a ha; simpa using hs a ha
  | insert i T hi ih =>
    intro A hA
    obtain ⟨g, h1, h2, h3, h4, h5⟩ := ih (A.image (up A i)) (up_union i hA)
    have hm : ∀ a ∈ A, up A i a ∈ A.image (up A i) := fun a ha => mem_image_of_mem _ ha
    have himg : A.image (fun a => g (up A i a)) = (A.image (up A i)).image g := by
      rw [image_image]; rfl
    -- the asymmetric key case
    have key : ∀ a ∈ A, ∀ b ∈ A, a ≠ b → a ∪ b ⊆ g (up A i a) → a ∪ b ⊆ g (up A i b) →
        insert i a ∉ A → insert i b ∈ A → False := by
      intro a ha b hb hab hga hgb hia hib
      have e1 : up A i a = insert i a := if_neg hia
      have e2 : up A i b = b := if_pos hib
      have hab' : a ∪ b ∈ A := hA a ha b hb
      have habi : insert i (a ∪ b) ∈ A := by
        rw [← union_insert]; exact hA _ ha _ hib
      have m1 : a ∪ b ∈ A.image (up A i) := mem_up_of_both hab' habi
      by_cases hbe : b = a ∪ b
      · -- a ⊆ b
        have m2 : insert i b ∈ A.image (up A i) := mem_up_of_insert hb
        have m3 := hm a ha
        rw [e1] at m3 hga
        have hne : insert i a ≠ insert i b := by
          intro h; rw [h] at hia; exact hia hib
        have hsub : insert i a ∪ insert i b = insert i b := by
          rw [insert_union, union_insert, insert_idem, ← hbe]
        have higa : i ∈ g (insert i a) := h1 _ m3 (mem_insert_self _ _)
        refine h3 _ m3 _ m2 hne ?_ ?_
        · rw [hsub]
          exact insert_subset higa (subset_union_right.trans hga)
        · rw [hsub]; exact h1 _ m2
      · have m2 := hm b hb
        rw [e2] at m2 hgb
        have hsub : b ∪ (a ∪ b) = a ∪ b := by
          rw [union_comm, union_assoc, union_self]
        refine h3 _ m2 _ m1 hbe ?_ ?_
        · rw [hsub]; exact hgb
        · rw [hsub]; exact h1 _ m1
    refine ⟨fun a => g (up A i a), ?_, ?_, ?_, ?_, ?_⟩
    · intro a ha; exact (sub_up A i a).trans (h1 _ (hm a ha))
    · intro a ha
      refine (h2 _ (hm a ha)).trans ?_
      refine union_subset ((up_sub A i a).trans ?_) ?_
      · intro x hx; simp only [mem_insert, mem_union] at hx ⊢; tauto
      · intro x hx; simp only [mem_insert, mem_union]; tauto
    · intro a ha b hb hab hga hgb
      by_cases hia : insert i a ∈ A <;> by_cases hib : insert i b ∈ A
      · have e1 : up A i a = a := if_pos hia
        have e2 : up A i b = b := if_pos hib
        have ma := hm a ha
        have mb := hm b hb
        simp only [e1, e2] at hga hgb ma mb
        exact h3 a ma b mb hab hga hgb
      · exact key b hb a ha hab.symm (by rwa [union_comm]) (by rwa [union_comm]) hib hia
      · exact key a ha b hb hab hga hgb hia hib
      · have e1 : up A i a = insert i a := if_neg hia
        have e2 : up A i b = insert i b := if_neg hib
        have ma := hm a ha
        have mb := hm b hb
        simp only [e1, e2] at hga hgb ma mb
        have higa : i ∈ g (insert i a) := h1 _ ma (mem_insert_self _ _)
        have higb : i ∈ g (insert i b) := h1 _ mb (mem_insert_self _ _)
        have hsub : insert i a ∪ insert i b = insert i (a ∪ b) := by
          rw [insert_union, union_insert, insert_idem]
        by_cases hne : insert i a = insert i b
        · -- then one of a, b contains i, contradiction with not in A
          by_cases hai : i ∈ a
          · rw [insert_eq_of_mem hai] at hia; exact hia ha
          · by_cases hbi : i ∈ b
            · rw [insert_eq_of_mem hbi] at hib; exact hib hb
            · apply hab
              rw [← erase_insert hai, hne, erase_insert hbi]
        · refine h3 _ ma _ mb hne ?_ ?_
          · rw [hsub]; exact insert_subset higa hga
          · rw [hsub]; exact insert_subset higb hgb
    · intro t ht a ha
      rw [himg]
      rcases mem_insert.1 ht with rfl | ht
      · refine h5 t ?_ _ (hm a ha)
        intro a' ha'
        obtain ⟨b, hb, rfl⟩ := mem_image.1 ha'
        by_cases hib : insert t b ∈ A
        · have e : up A t b = b := if_pos hib
          rw [e]; exact mem_up_of_insert hb
        · have e : up A t b = insert t b := if_neg hib
          rw [e, insert_idem]; exact mem_up_of_insert hb
      · exact h4 t ht _ (hm a ha)
    · intro s hs a ha
      rw [himg]
      exact h5 s (up_closed i s hs) _ (hm a ha)

lemma amgm {ι : Type*} (A : Finset ι) (hA : A.Nonempty) (e : ι → ℕ)
    (h : ∑ a ∈ A, ((1:ℝ) / 2) ^ e a ≤ 1) : A.card ^ A.card ≤ 2 ^ (∑ a ∈ A, e a) := by
  have h1 : ∏ a ∈ A, ((A.card : ℝ) * (1 / 2) ^ e a) ≤ 1 := by
    calc ∏ a ∈ A, ((A.card : ℝ) * (1 / 2) ^ e a)
        ≤ ∏ a ∈ A, Real.exp ((A.card : ℝ) * (1 / 2) ^ e a - 1) := by
          apply Finset.prod_le_prod₀
          · intro a _; positivity
          · intro a _
            have := Real.add_one_le_exp ((A.card : ℝ) * (1 / 2) ^ e a - 1)
            linarith
      _ = Real.exp ((A.card : ℝ) * (∑ a ∈ A, (1 / 2) ^ e a) - A.card) := by
          rw [← Real.exp_sum, Finset.sum_sub_distrib, Finset.mul_sum]; simp
      _ ≤ 1 := by
          rw [Real.exp_le_one_iff]
          have : (0:ℝ) ≤ A.card := by positivity
          nlinarith
  rw [Finset.prod_mul_distrib, Finset.prod_const, Finset.prod_pow_eq_pow_sum, one_div, inv_pow,
    ← div_eq_mul_inv, div_le_one (by positivity)] at h1
  exact_mod_cast h1

end P4

theorem problem4 {α : Type*} [DecidableEq α]
    (A : Finset (Finset α)) (hA : A.Nonempty)
    (hunion : ∀ a ∈ A, ∀ b ∈ A, a ∪ b ∈ A) :
    A.card ^ A.card ≤ 2 ^ (2 * ∑ a ∈ A, a.card) := by
  classical
  open Finset in
  set X : Finset α := A.sup id with hX
  have hsX : ∀ a ∈ A, a ⊆ X := fun a ha => Finset.le_sup (f := id) ha
  obtain ⟨g, h1, h2, h3, h4, -⟩ := P4.exists_g X A hunion
  have hgX : ∀ a ∈ A, g a ⊆ X := fun a ha => (h2 a ha).trans (union_subset (hsX a ha) (Subset.refl _))
  have hinj : ∀ a ∈ A, ∀ b ∈ A, g a = g b → a = b := by
    intro a ha b hb hab
    by_contra hne
    exact h3 a ha b hb hne (union_subset (h1 a ha) (hab ▸ h1 b hb))
      (union_subset (hab ▸ h1 a ha) (h1 b hb))
  -- edge count
  have hedge : ∑ a ∈ A, (X \ g a).card ≤ ∑ a ∈ A, a.card := by
    rw [← card_sigma, ← card_sigma]
    have hex : ∀ p : (_ : Finset α) × α, p ∈ A.sigma (fun a => X \ g a) →
        ∃ b ∈ A, g b = insert p.2 (g p.1) := by
      intro p hp
      rw [mem_sigma, mem_sdiff] at hp
      obtain ⟨b, hb, hb'⟩ := mem_image.1 (h4 p.2 hp.2.1 p.1 hp.1)
      exact ⟨b, hb, hb'⟩
    choose! B hB hB' using hex
    refine card_le_card_of_injOn (fun p => ⟨B p, p.2⟩) ?_ ?_
    · intro p hp
      have hp' := hp
      rw [mem_coe] at hp'
      rw [mem_coe, mem_sigma]
      refine ⟨hB p hp', ?_⟩
      have hq := mem_sigma.1 hp'
      rw [mem_sdiff] at hq
      by_contra hni
      simp only at hni
      have hbs : B p ⊆ g p.1 := by
        intro x hx
        have := h1 _ (hB p hp') hx
        rw [hB' p hp', mem_insert] at this
        rcases this with h | h
        · rw [h] at hx; exact absurd hx hni
        · exact h
      have hne : p.1 ≠ B p := by
        intro h
        have h6 := hB' p hp'
        rw [← h] at h6
        apply hq.2.2
        rw [h6]; exact mem_insert_self _ _
      refine h3 _ hq.1 _ (hB p hp') hne (union_subset (h1 _ hq.1) hbs) ?_
      rw [hB' p hp']
      exact (union_subset (h1 _ hq.1) hbs).trans (subset_insert _ _)
    · intro p hp q hq hpq
      rw [mem_coe] at hp hq
      have e1 : B p = B q := congrArg Sigma.fst hpq
      have e2 : p.2 = q.2 := by simpa using (Sigma.mk.inj_iff.1 hpq).2
      have mp := mem_sigma.1 hp
      have mq := mem_sigma.1 hq
      rw [mem_sdiff] at mp mq
      have e3 : g p.1 = g q.1 := by
        have h6 := hB' p hp
        rw [e1, hB' q hq, e2] at h6
        have h7 := mp.2.2
        rw [e2] at h7
        rw [← erase_insert h7, ← h6, erase_insert mq.2.2]
      have e4 := hinj _ mp.1 _ mq.1 e3
      exact Sigma.ext e4 (heq_of_eq e2)
  -- Kraft inequality
  have hkraft : ∑ a ∈ A, 2 ^ ((g a).card - a.card) ≤ 2 ^ X.card := by
    have : ∀ a ∈ A, 2 ^ ((g a).card - a.card) = (Icc a (g a)).card := fun a ha =>
      (card_Icc_finset (h1 a ha)).symm
    rw [sum_congr rfl this, ← card_biUnion, ← card_powerset]
    · apply card_le_card
      intro x hx
      obtain ⟨a, ha, hx⟩ := mem_biUnion.1 hx
      exact mem_powerset.2 ((mem_Icc.1 hx).2.trans (hgX a ha))
    · intro a ha b hb hab
      rw [Function.onFun, disjoint_left]
      intro x hxa hxb
      rw [mem_Icc] at hxa hxb
      exact h3 a ha b hb hab (union_subset (h1 a ha) (hxb.1.trans hxa.2))
        (union_subset (hxa.1.trans hxb.2) (h1 b hb))
  have hfin := P4.amgm A hA (fun a => a.card + (X \ g a).card) (by
    have hk : (∑ a ∈ A, (2:ℝ) ^ ((g a).card - a.card)) ≤ 2 ^ X.card := by exact_mod_cast hkraft
    have e : ∀ a ∈ A, ((1:ℝ) / 2) ^ (a.card + (X \ g a).card)
        = 2 ^ ((g a).card - a.card) / 2 ^ X.card := by
      intro a ha
      have c1 := card_le_card (h1 a ha)
      have c2 := card_sdiff_add_card_eq_card (hgX a ha)
      rw [one_div, inv_pow, eq_div_iff (by positivity), inv_mul_eq_iff_eq_mul₀ (by positivity),
        ← pow_add]
      congr 1; omega
    rw [sum_congr rfl e, ← sum_div]
    exact (div_le_one (by positivity)).2 hk)
  refine hfin.trans (Nat.pow_le_pow_right (by norm_num) ?_)
  rw [sum_add_distrib]
  omega

#print axioms problem4
