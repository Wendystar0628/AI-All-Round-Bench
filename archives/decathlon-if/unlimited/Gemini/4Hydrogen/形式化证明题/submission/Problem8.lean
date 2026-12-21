import Mathlib.Algebra.BigOperators.Fin
import Mathlib.Data.Nat.Choose.Sum
import Mathlib.Data.Nat.Factorization.Induction
import Mathlib.Data.ZMod.Basic
import Mathlib.FieldTheory.ChevalleyWarning
import Mathlib.FieldTheory.Finite.Basic
import Mathlib.Tactic.Linarith
import Mathlib.Tactic.Ring

open Finset

private lemma card_subtype_ne_zero (p : ℕ) [Fact p.Prime] :
    Fintype.card { y : ZMod p // y ≠ 0 } = p - 1 := by
  have h1 := Fintype.card_subtype_compl (fun y : ZMod p => y = 0)
  have h2 : Fintype.card { y : ZMod p // y = 0 } = 1 := Fintype.card_unique
  rw [h2, ZMod.card] at h1
  exact h1

private lemma chevalley_warning_indicator {p k : ℕ} (hp : p.Prime)
    {α : Type*} [Fintype α] [DecidableEq α]
    (g : α → Fin k → ZMod p) (hdeg : k * (p - 1) < Fintype.card α) :
    ∑ A ∈ (Finset.univ : Finset (Finset α)).filter
        (fun A => ∀ j : Fin k, ∑ i ∈ A, g i j = 0),
      (-1 : ZMod p) ^ A.card = 0 := by
  classical
  have : Fact p.Prime := ⟨hp⟩
  let P : Fin k → MvPolynomial α (ZMod p) := fun j =>
    ∑ i : α, MvPolynomial.C (g i j) * MvPolynomial.X i ^ (p - 1)
  let Q : MvPolynomial α (ZMod p) := ∏ j : Fin k, (1 - P j ^ (p - 1))
  have hP_deg : ∀ j : Fin k, (P j).totalDegree ≤ p - 1 := by
    intro j
    refine MvPolynomial.totalDegree_finsetSum_le fun i _ => ?_
    refine (MvPolynomial.totalDegree_mul _ _).trans ?_
    rw [MvPolynomial.totalDegree_C, zero_add, MvPolynomial.totalDegree_X_pow]
  have hfac_deg : ∀ j : Fin k, (1 - P j ^ (p - 1)).totalDegree ≤ (p - 1) * (p - 1) := by
    intro j
    refine (MvPolynomial.totalDegree_sub _ _).trans (max_le ?_ ?_)
    · simp
    · refine (MvPolynomial.totalDegree_pow _ _).trans ?_
      exact Nat.mul_le_mul_left (p - 1) (hP_deg j)
  have hQ_deg : Q.totalDegree < (Fintype.card (ZMod p) - 1) * Fintype.card α := by
    have hsum : Q.totalDegree ≤ ∑ j : Fin k, (1 - P j ^ (p - 1)).totalDegree :=
      MvPolynomial.totalDegree_finsetProd _ _
    have hle : Q.totalDegree ≤ k * ((p - 1) * (p - 1)) := by
      refine hsum.trans ?_
      calc ∑ j : Fin k, (1 - P j ^ (p - 1)).totalDegree
          ≤ ∑ _j : Fin k, (p - 1) * (p - 1) := Finset.sum_le_sum fun j _ => hfac_deg j
        _ = k * ((p - 1) * (p - 1)) := by simp
    have hp1 : 0 < p - 1 := Nat.sub_pos_of_lt hp.one_lt
    have hlt : k * (p - 1) * (p - 1) < Fintype.card α * (p - 1) :=
      Nat.mul_lt_mul_of_pos_right hdeg hp1
    rw [ZMod.card p, mul_comm (p - 1) (Fintype.card α)]
    linarith
  have hcw := MvPolynomial.sum_eval_eq_zero Q hQ_deg
  let supp : (α → ZMod p) → Finset α := fun x => Finset.univ.filter (fun i => x i ≠ 0)
  have hpow_ind : ∀ a : ZMod p, a ^ (p - 1) = if a ≠ 0 then (1 : ZMod p) else 0 := by
    intro a
    by_cases ha : a = 0
    · simp [ha, zero_pow (Nat.sub_ne_zero_of_lt hp.one_lt)]
    · simp [ha, ZMod.pow_card_sub_one_eq_one ha]
  have hone_sub : ∀ a : ZMod p, (1 : ZMod p) - a ^ (p - 1) = if a = 0 then 1 else 0 := by
    intro a
    rw [hpow_ind]
    by_cases ha : a = 0 <;> simp [ha]
  have heval_P : ∀ (x : α → ZMod p) (j : Fin k),
      MvPolynomial.eval x (P j) = ∑ i ∈ supp x, g i j := by
    intro x j
    simp only [P, map_sum, map_mul, MvPolynomial.eval_C, map_pow, MvPolynomial.eval_X]
    calc ∑ i : α, g i j * (x i) ^ (p - 1)
        = ∑ i : α, (if x i ≠ 0 then g i j else 0) := by
          refine Finset.sum_congr rfl fun i _ => ?_
          rw [hpow_ind]
          split_ifs <;> simp
      _ = ∑ i ∈ supp x, g i j := by
          rw [← Finset.sum_filter]
  have heval_Q : ∀ x : α → ZMod p,
      MvPolynomial.eval x Q = if ∀ j : Fin k, ∑ i ∈ supp x, g i j = 0 then 1 else 0 := by
    intro x
    simp only [Q, map_prod, map_sub, map_one, map_pow, heval_P]
    simp only [hone_sub]
    rw [Finset.prod_boole]
    simp
  have hfib_card : ∀ A : Finset α,
      (Finset.univ.filter (fun x : α → ZMod p => supp x = A)).card = (p - 1) ^ A.card := by
    intro A
    let e : { x : α → ZMod p // supp x = A } ≃ (A → { y : ZMod p // y ≠ 0 }) :=
      { toFun := fun x i => ⟨x.1 i.1, by
          have hi : i.1 ∈ supp x.1 := by rw [x.2]; exact i.2
          exact (Finset.mem_filter.mp hi).2⟩
        invFun := fun u => ⟨fun i => if hi : i ∈ A then (u ⟨i, hi⟩).1 else 0, by
          ext i
          simp only [supp, Finset.mem_filter, Finset.mem_univ, true_and]
          constructor
          · intro h
            by_contra hiA
            simp [hiA] at h
          · intro hiA
            simp [hiA]
            exact (u ⟨i, hiA⟩).2⟩
        left_inv := fun x => by
          ext i
          by_cases hiA : i ∈ A
          · simp [hiA]
          · have hnotin : i ∉ supp x.1 := by rw [x.2]; exact hiA
            simp only [supp, Finset.mem_filter, Finset.mem_univ, true_and, not_not] at hnotin
            simp [hiA, hnotin]
        right_inv := fun u => by
          ext ⟨i, hiA⟩
          simp [hiA] }
    have hc : (Finset.univ.filter (fun x : α → ZMod p => supp x = A)).card =
        Fintype.card { x : α → ZMod p // supp x = A } := by
      rw [Fintype.card_subtype]
    rw [hc, Fintype.card_congr e, Fintype.card_fun, card_subtype_ne_zero p, Fintype.card_coe]
  have hsum_fib : (∑ x : α → ZMod p, MvPolynomial.eval x Q) =
      ∑ A ∈ (Finset.univ : Finset (Finset α)).filter
          (fun A => ∀ j : Fin k, ∑ i ∈ A, g i j = 0),
        (-1 : ZMod p) ^ A.card := by
    calc (∑ x : α → ZMod p, MvPolynomial.eval x Q)
        = ∑ A : Finset α, ∑ x ∈ Finset.univ.filter (fun x => supp x = A),
            MvPolynomial.eval x Q := (Finset.sum_fiberwise Finset.univ supp _).symm
      _ = ∑ A : Finset α, ∑ x ∈ Finset.univ.filter (fun x => supp x = A),
            (if ∀ j : Fin k, ∑ i ∈ A, g i j = 0 then (1 : ZMod p) else 0) := by
          refine Finset.sum_congr rfl fun A _ => Finset.sum_congr rfl fun x hx => ?_
          rw [heval_Q, (Finset.mem_filter.mp hx).2]
      _ = ∑ A : Finset α,
            (if ∀ j : Fin k, ∑ i ∈ A, g i j = 0 then (((p - 1 : ℕ) : ZMod p) ^ A.card) else 0) := by
          refine Finset.sum_congr rfl fun A _ => ?_
          rw [Finset.sum_const, hfib_card A, nsmul_eq_mul]
          split_ifs <;> simp
      _ = ∑ A : Finset α,
            (if ∀ j : Fin k, ∑ i ∈ A, g i j = 0 then (-1 : ZMod p) ^ A.card else 0) := by
          have hpm1 : ((p - 1 : ℕ) : ZMod p) = -1 := by
            rw [Nat.cast_sub hp.one_lt.le, ZMod.natCast_self, zero_sub, Nat.cast_one]
          refine Finset.sum_congr rfl fun A _ => ?_
          split_ifs
          · rw [hpm1]
          · rfl
      _ = ∑ A ∈ (Finset.univ : Finset (Finset α)).filter
            (fun A => ∀ j : Fin k, ∑ i ∈ A, g i j = 0),
          (-1 : ZMod p) ^ A.card := by
          rw [← Finset.sum_filter]
  exact hsum_fib.symm.trans hcw

private lemma chevalley_three_eq {p : ℕ} (hp : p.Prime) {m : ℕ}
    (f : Fin m → ZMod p × ZMod p) (U : Finset (Fin m)) (hU : 3 * p - 2 ≤ U.card) :
    ∑ A ∈ U.powerset.filter (fun A => p ∣ A.card ∧ ∑ i ∈ A, f i = 0),
      (-1 : ZMod p) ^ A.card = 0 := by
  classical
  have hcw := chevalley_warning_indicator hp
    (α := U) (k := 3)
    (g := fun i => Fin.cases (1 : ZMod p) (Fin.cases (f i.1).1 (fun _ => (f i.1).2))) (by
      rw [Fintype.card_coe]
      have := hp.two_le
      omega)
  refine Eq.trans ?_ hcw
  refine Finset.sum_bij (fun A hA => A.subtype (· ∈ U)) ?_ ?_ ?_ ?_
  · intro A hA
    rw [Finset.mem_filter, Finset.mem_powerset] at hA
    rw [Finset.mem_filter]
    refine ⟨Finset.mem_univ _, fun j => ?_⟩
    have hcard_sub : (A.subtype (· ∈ U)).card = A.card := by
      refine Finset.card_bij (fun i _ => i.1) ?_ ?_ ?_
      · intro i hi; exact Finset.mem_subtype.mp hi
      · intro i₁ _ i₂ _ h; exact Subtype.ext h
      · intro i hi; exact ⟨⟨i, hA.1 hi⟩, Finset.mem_subtype.mpr hi, rfl⟩
    have hsumf : ∑ i ∈ A.subtype (· ∈ U), f i.1 = ∑ i ∈ A, f i := by
      refine Finset.sum_bij (fun i _ => i.1) ?_ ?_ ?_ ?_
      · intro i hi; exact Finset.mem_subtype.mp hi
      · intro i₁ _ i₂ _ h; exact Subtype.ext h
      · intro i hi; exact ⟨⟨i, hA.1 hi⟩, Finset.mem_subtype.mpr hi, rfl⟩
      · intro i _; rfl
    refine Fin.cases ?_ (Fin.cases ?_ ?_) j
    · simp only [Fin.cases_zero, Finset.sum_const, nsmul_eq_mul, mul_one]
      rw [hcard_sub, ZMod.natCast_eq_zero_iff]
      exact hA.2.1
    · simp only [Fin.cases_succ, Fin.cases_zero]
      have hfst : (∑ i ∈ A.subtype (· ∈ U), (f i.1).1) = (∑ i ∈ A.subtype (· ∈ U), f i.1).1 :=
        Prod.fst_sum.symm
      rw [hfst, hsumf, hA.2.2, Prod.fst_zero]
    · intro _
      simp only [Fin.cases_succ]
      have hsnd : (∑ i ∈ A.subtype (· ∈ U), (f i.1).2) = (∑ i ∈ A.subtype (· ∈ U), f i.1).2 :=
        Prod.snd_sum.symm
      rw [hsnd, hsumf, hA.2.2, Prod.snd_zero]
  · intro A₁ hA₁ A₂ hA₂ heq
    rw [Finset.mem_filter, Finset.mem_powerset] at hA₁ hA₂
    ext x
    constructor
    · intro hx
      have hx' : (⟨x, hA₁.1 hx⟩ : U) ∈ A₁.subtype (· ∈ U) := Finset.mem_subtype.mpr hx
      rw [heq] at hx'
      exact Finset.mem_subtype.mp hx'
    · intro hx
      have hx' : (⟨x, hA₂.1 hx⟩ : U) ∈ A₂.subtype (· ∈ U) := Finset.mem_subtype.mpr hx
      rw [← heq] at hx'
      exact Finset.mem_subtype.mp hx'
  · intro B hB
    rw [Finset.mem_filter] at hB
    refine ⟨B.map ⟨Subtype.val, Subtype.val_injective⟩, ?_, ?_⟩
    · rw [Finset.mem_filter, Finset.mem_powerset]
      have hsub : B.map ⟨Subtype.val, Subtype.val_injective⟩ ⊆ U := by
        intro x hx
        rcases Finset.mem_map.mp hx with ⟨i, _, rfl⟩
        exact i.2
      have hsum : ∑ i ∈ B.map ⟨Subtype.val, Subtype.val_injective⟩, f i = 0 := by
        rw [Finset.sum_map]
        ext
        · rw [Prod.fst_sum]
          have h1 := hB.2 (Fin.succ 0)
          simp only [Fin.cases_succ, Fin.cases_zero] at h1
          exact h1
        · rw [Prod.snd_sum]
          have h2 := hB.2 (Fin.succ (Fin.succ 0))
          simp only [Fin.cases_succ] at h2
          exact h2
      have hdvd : p ∣ (B.map ⟨Subtype.val, Subtype.val_injective⟩).card := by
        rw [Finset.card_map, ← ZMod.natCast_eq_zero_iff]
        have h0 := hB.2 0
        simp only [Fin.cases_zero, Finset.sum_const, nsmul_eq_mul, mul_one] at h0
        exact h0
      exact ⟨hsub, hdvd, hsum⟩
    · ext ⟨x, hxU⟩
      rw [Finset.mem_subtype, Finset.mem_map]
      constructor
      · rintro ⟨⟨y, hyU⟩, hyB, rfl⟩
        exact hyB
      · intro hxB
        exact ⟨⟨x, hxU⟩, hxB, rfl⟩
  · intro A hA
    rw [Finset.mem_filter, Finset.mem_powerset] at hA
    have hcard : (A.subtype (· ∈ U)).card = A.card := by
      refine Finset.card_bij (fun i _ => i.1) ?_ ?_ ?_
      · intro i hi; exact Finset.mem_subtype.mp hi
      · intro i₁ _ i₂ _ h; exact Subtype.ext h
      · intro i hi; exact ⟨⟨i, hA.1 hi⟩, Finset.mem_subtype.mpr hi, rfl⟩
    rw [hcard]

private lemma chevalley_two_eq {p : ℕ} (hp : p.Prime) {m : ℕ}
    (f : Fin m → ZMod p × ZMod p) (A₀ : Finset (Fin m)) (hA₀ : A₀.card = 2 * p) :
    ∑ B ∈ A₀.powerset.filter (fun B => ∑ i ∈ B, f i = 0),
      (-1 : ZMod p) ^ B.card = 0 := by
  classical
  have hcw := chevalley_warning_indicator hp
    (α := A₀) (k := 2) (g := fun i => Fin.cases (f i.1).1 (fun _ => (f i.1).2)) (by
      rw [Fintype.card_coe, hA₀]
      have := hp.two_le
      omega)
  refine Eq.trans ?_ hcw
  refine Finset.sum_bij (fun B hB => B.subtype (· ∈ A₀)) ?_ ?_ ?_ ?_
  · intro B hB
    rw [Finset.mem_filter, Finset.mem_powerset] at hB
    rw [Finset.mem_filter]
    refine ⟨Finset.mem_univ _, fun j => ?_⟩
    have hsumf : ∑ i ∈ B.subtype (· ∈ A₀), f i.1 = ∑ i ∈ B, f i := by
      refine Finset.sum_bij (fun i _ => i.1) ?_ ?_ ?_ ?_
      · intro i hi; exact Finset.mem_subtype.mp hi
      · intro i₁ _ i₂ _ h; exact Subtype.ext h
      · intro i hi; exact ⟨⟨i, hB.1 hi⟩, Finset.mem_subtype.mpr hi, rfl⟩
      · intro i _; rfl
    refine Fin.cases ?_ ?_ j
    · simp only [Fin.cases_zero]
      have hfst : (∑ i ∈ B.subtype (· ∈ A₀), (f i.1).1) = (∑ i ∈ B.subtype (· ∈ A₀), f i.1).1 :=
        Prod.fst_sum.symm
      rw [hfst, hsumf, hB.2, Prod.fst_zero]
    · intro _
      simp only [Fin.cases_succ]
      have hsnd : (∑ i ∈ B.subtype (· ∈ A₀), (f i.1).2) = (∑ i ∈ B.subtype (· ∈ A₀), f i.1).2 :=
        Prod.snd_sum.symm
      rw [hsnd, hsumf, hB.2, Prod.snd_zero]
  · intro B₁ hB₁ B₂ hB₂ heq
    rw [Finset.mem_filter, Finset.mem_powerset] at hB₁ hB₂
    ext x
    constructor
    · intro hx
      have hx' : (⟨x, hB₁.1 hx⟩ : A₀) ∈ B₁.subtype (· ∈ A₀) := Finset.mem_subtype.mpr hx
      rw [heq] at hx'
      exact Finset.mem_subtype.mp hx'
    · intro hx
      have hx' : (⟨x, hB₂.1 hx⟩ : A₀) ∈ B₂.subtype (· ∈ A₀) := Finset.mem_subtype.mpr hx
      rw [← heq] at hx'
      exact Finset.mem_subtype.mp hx'
  · intro B hB
    rw [Finset.mem_filter] at hB
    refine ⟨B.map ⟨Subtype.val, Subtype.val_injective⟩, ?_, ?_⟩
    · rw [Finset.mem_filter, Finset.mem_powerset]
      have hsub : B.map ⟨Subtype.val, Subtype.val_injective⟩ ⊆ A₀ := by
        intro x hx
        rcases Finset.mem_map.mp hx with ⟨i, _, rfl⟩
        exact i.2
      have hsum : ∑ i ∈ B.map ⟨Subtype.val, Subtype.val_injective⟩, f i = 0 := by
        rw [Finset.sum_map]
        ext
        · rw [Prod.fst_sum]
          have h0 := hB.2 0
          simp only [Fin.cases_zero] at h0
          exact h0
        · rw [Prod.snd_sum]
          have h1 := hB.2 (Fin.succ 0)
          simp only [Fin.cases_succ] at h1
          exact h1
      exact ⟨hsub, hsum⟩
    · ext ⟨x, hxA⟩
      rw [Finset.mem_subtype, Finset.mem_map]
      constructor
      · rintro ⟨⟨y, hyA⟩, hyB, rfl⟩
        exact hyB
      · intro hxB
        exact ⟨⟨x, hxA⟩, hxB, rfl⟩
  · intro B hB
    rw [Finset.mem_filter, Finset.mem_powerset] at hB
    have hcard : (B.subtype (· ∈ A₀)).card = B.card := by
      refine Finset.card_bij (fun i _ => i.1) ?_ ?_ ?_
      · intro i hi; exact Finset.mem_subtype.mp hi
      · intro i₁ _ i₂ _ h; exact Subtype.ext h
      · intro i hi; exact ⟨⟨i, hB.1 hi⟩, Finset.mem_subtype.mpr hi, rfl⟩
    rw [hcard]

private lemma kemnitz_odd_prime {p : ℕ} (hp : p.Prime) (hp2 : p ≠ 2)
    (f : Fin (4 * p - 3) → ZMod p × ZMod p) :
    ∃ s : Finset (Fin (4 * p - 3)), s.card = p ∧ ∑ i ∈ s, f i = 0 := by
  classical
  have hp_ge3 : 3 ≤ p := by
    have := hp.two_le
    omega
  have hp_odd : p % 2 = 1 := by
    rcases hp.eq_two_or_odd with rfl | h
    · exact absurd rfl hp2
    · exact h
  have : Fact p.Prime := ⟨hp⟩
  by_contra hno
  push Not at hno
  have hno3p : ∀ s : Finset (Fin (4 * p - 3)), s.card = 3 * p → ∑ i ∈ s, f i ≠ 0 := by
    intro s hs hsum
    have hs_pos : 0 < s.card := by omega
    obtain ⟨x, hx⟩ := Finset.card_pos.mp hs_pos
    let U := s.erase x
    have hU_card : 3 * p - 2 ≤ U.card := by
      have : U.card = s.card - 1 := Finset.card_erase_of_mem hx
      omega
    have hcw := chevalley_three_eq hp f U hU_card
    let F := U.powerset.filter (fun A => p ∣ A.card ∧ ∑ i ∈ A, f i = 0)
    have hF_empty : ∅ ∈ F := by
      simp [F, Finset.empty_subset]
    have hF_sub : ∀ A ∈ F, A = ∅ ∨ A.card = 2 * p := by
      intro A hA
      rw [Finset.mem_filter, Finset.mem_powerset] at hA
      have hle : A.card ≤ 3 * p - 1 := by
        have : U.card = 3 * p - 1 := by rw [Finset.card_erase_of_mem hx, hs]
        exact (Finset.card_le_card hA.1).trans_eq this
      obtain ⟨m, hm⟩ := hA.2.1
      rcases m with _ | _ | _ | m
      · left; exact Finset.card_eq_zero.mp (by omega)
      · exact absurd hA.2.2 (hno A (by omega))
      · right; omega
      · exfalso
        have h3p : 3 * p ≤ A.card := by
          rw [hm]
          nlinarith
        omega
    have hF_split : ∑ A ∈ F, (-1 : ZMod p) ^ A.card =
        1 + ((F.erase ∅).card : ZMod p) := by
      rw [← Finset.add_sum_erase F _ hF_empty]
      simp only [Finset.card_empty, pow_zero]
      congr 1
      calc ∑ A ∈ F.erase ∅, (-1 : ZMod p) ^ A.card
          = ∑ _A ∈ F.erase ∅, (1 : ZMod p) := by
            refine Finset.sum_congr rfl fun A hA => ?_
            have hA' := Finset.mem_of_mem_erase hA
            rcases hF_sub A hA' with h0 | h2p
            · exact absurd h0 (Finset.ne_of_mem_erase hA)
            · rw [h2p, pow_mul]
              simp
        _ = ((F.erase ∅).card : ZMod p) := by simp
    rw [hF_split] at hcw
    have hcard_ne0 : (F.erase ∅).card ≠ 0 := by
      intro h0
      rw [h0, Nat.cast_zero, add_zero] at hcw
      exact one_ne_zero hcw
    obtain ⟨C, hC⟩ := Finset.card_pos.mp (Nat.pos_of_ne_zero hcard_ne0)
    have hC_mem := Finset.mem_of_mem_erase hC
    have hC_ne0 : C ≠ ∅ := Finset.ne_of_mem_erase hC
    have hC_2p : C.card = 2 * p := (hF_sub C hC_mem).resolve_left hC_ne0
    rw [Finset.mem_filter, Finset.mem_powerset] at hC_mem
    have hCs : C ⊆ s := hC_mem.1.trans (Finset.erase_subset _ _)
    have hsc_card : (s \ C).card = p := by
      rw [Finset.card_sdiff_of_subset hCs, hs, hC_2p]
      omega
    have hsc_sum : ∑ i ∈ s \ C, f i = 0 := by
      have := Finset.sum_sdiff hCs (f := f)
      rw [hC_mem.2.2, add_zero] at this
      exact this.trans hsum
    exact hno (s \ C) hsc_card hsc_sum
  have hU_cong : ∀ U : Finset (Fin (4 * p - 3)), 3 * p - 2 ≤ U.card →
      ((U.powerset.filter (fun A => A.card = 2 * p ∧ ∑ i ∈ A, f i = 0)).card : ZMod p) = -1 := by
    intro U hU
    have hcw := chevalley_three_eq hp f U hU
    let F := U.powerset.filter (fun A => p ∣ A.card ∧ ∑ i ∈ A, f i = 0)
    let F2 := U.powerset.filter (fun A => A.card = 2 * p ∧ ∑ i ∈ A, f i = 0)
    have hF_empty : ∅ ∈ F := by simp [F, Finset.empty_subset]
    have hF_erase : F.erase ∅ = F2 := by
      ext A
      simp only [Finset.mem_erase, Finset.mem_filter, Finset.mem_powerset, F, F2]
      constructor
      · rintro ⟨hne, hsub, hdvd, hsum⟩
        refine ⟨hsub, ?_, hsum⟩
        have hle : A.card ≤ 4 * p - 3 := by
          exact (Finset.card_le_card (Finset.subset_univ A)).trans (by simp)
        obtain ⟨m, hm⟩ := hdvd
        rcases m with _ | _ | _ | _ | m
        · exact absurd (Finset.card_eq_zero.mp (by omega)) hne
        · exact absurd hsum (hno A (by omega))
        · omega
        · exact absurd hsum (hno3p A (by omega))
        · exfalso
          have h4p : 4 * p ≤ A.card := by
            rw [hm]
            nlinarith
          omega
      · rintro ⟨hsub, hcard, hsum⟩
        exact ⟨fun h0 => by simp [h0] at hcard; omega, hsub, ⟨2, by omega⟩, hsum⟩
    have hsum_F : ∑ A ∈ F, (-1 : ZMod p) ^ A.card = 1 + (F2.card : ZMod p) := by
      rw [← Finset.add_sum_erase F _ hF_empty, hF_erase]
      simp only [Finset.card_empty, pow_zero]
      congr 1
      calc ∑ A ∈ F2, (-1 : ZMod p) ^ A.card
          = ∑ _A ∈ F2, (1 : ZMod p) := by
            refine Finset.sum_congr rfl fun A hA => ?_
            rw [(Finset.mem_filter.mp hA).2.1, pow_mul]
            simp
        _ = (F2.card : ZMod p) := by simp
    rw [hsum_F] at hcw
    exact eq_neg_of_add_eq_zero_right hcw
  let G : Finset (Finset (Fin (4 * p - 3))) :=
    Finset.univ.filter (fun A => A.card = 2 * p ∧ ∑ i ∈ A, f i = 0)
  have hG_card : (G.card : ZMod p) = -1 := by
    have hG_eq : G = Finset.univ.powerset.filter (fun A => A.card = 2 * p ∧ ∑ i ∈ A, f i = 0) := by
      ext A
      simp [G]
    rw [hG_eq]
    exact hU_cong Finset.univ (by simp; omega)
  have hdisj_cong : ∀ T : Finset (Fin (4 * p - 3)), T.card ≤ p - 1 →
      ((G.filter (fun A => Disjoint A T)).card : ZMod p) = -1 := by
    intro T hT
    have hU : 3 * p - 2 ≤ (Finset.univ \ T).card := by
      rw [Finset.card_sdiff_of_subset (Finset.subset_univ T), Finset.card_univ, Fintype.card_fin]
      omega
    have hfilter_eq : G.filter (fun A => Disjoint A T) =
        (Finset.univ \ T).powerset.filter (fun A => A.card = 2 * p ∧ ∑ i ∈ A, f i = 0) := by
      ext A
      simp [G, Finset.subset_sdiff]
      tauto
    rw [hfilter_eq]
    exact hU_cong (Finset.univ \ T) hU
  have hsum_pow_zmod : ∀ x : Finset (Fin (4 * p - 3)),
      (∑ T ∈ x.powerset, (-1 : ZMod p) ^ T.card) = if x = ∅ then 1 else 0 := by
    intro x
    rcases x.eq_empty_or_nonempty with rfl | hne
    · simp
    · have h := congrArg (Int.cast : ℤ → ZMod p) (Finset.sum_powerset_neg_one_pow_card_of_nonempty hne)
      push_cast at h
      split_ifs with hx
      · exact absurd hx hne.ne_empty
      · exact h
  have hsub_cong : ∀ B : Finset (Fin (4 * p - 3)), 1 ≤ B.card → B.card ≤ p - 1 →
      ((G.filter (fun A => B ⊆ A)).card : ZMod p) = 0 := by
    intro B hB1 hBp
    have h1 : ∑ T ∈ B.powerset, (-1 : ZMod p) ^ T.card *
        ((G.filter (fun A => Disjoint A T)).card : ZMod p) = 0 := by
      have heach : ∀ T ∈ B.powerset, (-1 : ZMod p) ^ T.card *
          ((G.filter (fun A => Disjoint A T)).card : ZMod p) = -((-1 : ZMod p) ^ T.card) := by
        intro T hT
        have hTc : T.card ≤ p - 1 := (Finset.card_le_card (Finset.mem_powerset.mp hT)).trans hBp
        rw [hdisj_cong T hTc, mul_neg_one]
      rw [Finset.sum_congr rfl heach, Finset.sum_neg_distrib, hsum_pow_zmod]
      have hne : B ≠ ∅ := by
        intro h
        rw [h, Finset.card_empty] at hB1
        omega
      simp [hne]
    have h2 : ∑ T ∈ B.powerset, (-1 : ZMod p) ^ T.card *
          ((G.filter (fun A => Disjoint A T)).card : ZMod p) =
        ((G.filter (fun A => B ⊆ A)).card : ZMod p) := by
      calc ∑ T ∈ B.powerset, (-1 : ZMod p) ^ T.card *
              ((G.filter (fun A => Disjoint A T)).card : ZMod p)
          = ∑ T ∈ B.powerset, ∑ A ∈ G,
              (if Disjoint A T then (-1 : ZMod p) ^ T.card else 0) := by
            refine Finset.sum_congr rfl fun T _ => ?_
            rw [← Finset.sum_filter, Finset.sum_const, nsmul_eq_mul, mul_comm]
        _ = ∑ A ∈ G, ∑ T ∈ B.powerset,
              (if Disjoint A T then (-1 : ZMod p) ^ T.card else 0) := Finset.sum_comm
        _ = ∑ A ∈ G, ∑ T ∈ (B \ A).powerset, (-1 : ZMod p) ^ T.card := by
            refine Finset.sum_congr rfl fun A _ => ?_
            rw [← Finset.sum_filter]
            congr 1
            ext T
            simp [Finset.subset_sdiff, Finset.mem_powerset, disjoint_comm]
        _ = ∑ A ∈ G, (if B ⊆ A then (1 : ZMod p) else 0) := by
            refine Finset.sum_congr rfl fun A _ => ?_
            simp only [hsum_pow_zmod, Finset.sdiff_eq_empty_iff_subset]
        _ = ((G.filter (fun A => B ⊆ A)).card : ZMod p) := by
            rw [← Finset.sum_filter]
            simp
    exact h2.symm.trans h1
  let smallAll : Finset (Finset (Fin (4 * p - 3))) :=
    Finset.univ.filter (fun B => 1 ≤ B.card ∧ B.card ≤ p - 1 ∧ ∑ i ∈ B, f i = 0)
  have hA0_eq : ∀ A₀ ∈ G,
      (2 : ZMod p) + 2 * ∑ B ∈ smallAll,
        (if B ⊆ A₀ then (-1 : ZMod p) ^ B.card else 0) = 0 := by
    intro A₀ hA₀
    have hA₀' := Finset.mem_filter.mp hA₀
    have h2cw := chevalley_two_eq hp f A₀ hA₀'.2.1
    let Sall := A₀.powerset.filter (fun B => ∑ i ∈ B, f i = 0)
    let Sprop := A₀.powerset.filter (fun B => 1 ≤ B.card ∧ B.card ≤ 2 * p - 1 ∧ ∑ i ∈ B, f i = 0)
    have h_split_all : ∑ B ∈ Sall, (-1 : ZMod p) ^ B.card =
        2 + ∑ B ∈ Sprop, (-1 : ZMod p) ^ B.card := by
      have h0 : ∅ ∈ Sall := by simp [Sall, Finset.empty_subset]
      have hA : A₀ ∈ Sall := by simp [Sall, hA₀'.2.2]
      have hAne0 : A₀ ≠ ∅ := by
        intro h
        rw [h, Finset.card_empty] at hA₀'
        omega
      have hAmem : A₀ ∈ Sall.erase ∅ := Finset.mem_erase.mpr ⟨hAne0, hA⟩
      have h_er : (Sall.erase ∅).erase A₀ = Sprop := by
        ext B
        simp only [Finset.mem_erase, Finset.mem_filter, Finset.mem_powerset, Sall, Sprop]
        constructor
        · rintro ⟨hBA0, hB0, hsub, hsum⟩
          refine ⟨hsub, ?_, ?_, hsum⟩
          · exact Nat.pos_of_ne_zero (fun hc => hB0 (Finset.card_eq_zero.mp hc))
          · have hlt : B.card < A₀.card := Finset.card_lt_card (Finset.ssubset_iff_subset_ne.mpr ⟨hsub, hBA0⟩)
            rw [hA₀'.2.1] at hlt
            omega
        · rintro ⟨hsub, h1, hhi, hsum⟩
          refine ⟨?_, ?_, hsub, hsum⟩
          · intro hEq
            rw [hEq, hA₀'.2.1] at hhi
            omega
          · intro h0
            rw [h0, Finset.card_empty] at h1
            omega
      rw [← Finset.add_sum_erase Sall _ h0, ← Finset.add_sum_erase (Sall.erase ∅) _ hAmem, h_er]
      simp only [Finset.card_empty, pow_zero]
      rw [hA₀'.2.1, pow_mul]
      simp
      ring
    let Slo := A₀.powerset.filter (fun B => 1 ≤ B.card ∧ B.card ≤ p - 1 ∧ ∑ i ∈ B, f i = 0)
    let Shi := A₀.powerset.filter (fun B => p + 1 ≤ B.card ∧ B.card ≤ 2 * p - 1 ∧ ∑ i ∈ B, f i = 0)
    have h_split_prop : ∑ B ∈ Sprop, (-1 : ZMod p) ^ B.card =
        ∑ B ∈ Slo, (-1 : ZMod p) ^ B.card + ∑ B ∈ Shi, (-1 : ZMod p) ^ B.card := by
      have hd : Disjoint Slo Shi := by
        rw [Finset.disjoint_filter]
        intro B _ h1 h2
        omega
      have hu : Sprop = Slo ∪ Shi := by
        ext B
        simp only [Finset.mem_union, Finset.mem_filter, Finset.mem_powerset, Sprop, Slo, Shi]
        constructor
        · rintro ⟨hsub, h1, hhi, hsum⟩
          have hnep : B.card ≠ p := fun hc => hno B hc hsum
          by_cases hlt : B.card ≤ p - 1
          · exact Or.inl ⟨hsub, h1, hlt, hsum⟩
          · exact Or.inr ⟨hsub, by omega, hhi, hsum⟩
        · rintro (⟨hsub, h1, hlt, hsum⟩ | ⟨hsub, hgt, hhi, hsum⟩)
          · exact ⟨hsub, h1, by omega, hsum⟩
          · exact ⟨hsub, by omega, hhi, hsum⟩
      rw [hu, Finset.sum_union hd]
    have h_hi_lo : ∑ B ∈ Shi, (-1 : ZMod p) ^ B.card = ∑ B ∈ Slo, (-1 : ZMod p) ^ B.card := by
      refine Finset.sum_bij (fun B _ => A₀ \ B) ?_ ?_ ?_ ?_
      · intro B hB
        simp only [Finset.mem_filter, Finset.mem_powerset, Shi, Slo] at hB ⊢
        have hc : (A₀ \ B).card = 2 * p - B.card := by
          rw [Finset.card_sdiff_of_subset hB.1, hA₀'.2.1]
        have hsum : ∑ i ∈ A₀ \ B, f i = 0 := by
          have := Finset.sum_sdiff hB.1 (f := f)
          rw [hB.2.2.2, add_zero] at this
          exact this.trans hA₀'.2.2
        exact ⟨Finset.sdiff_subset, by omega, by omega, hsum⟩
      · intro B₁ hB₁ B₂ hB₂ heq
        simp only [Finset.mem_filter, Finset.mem_powerset, Shi] at hB₁ hB₂
        have := congrArg (fun S => A₀ \ S) heq
        simpa [Finset.sdiff_sdiff_eq_self hB₁.1, Finset.sdiff_sdiff_eq_self hB₂.1] using this
      · intro B hB
        simp only [Finset.mem_filter, Finset.mem_powerset, Slo, Shi] at hB ⊢
        refine ⟨A₀ \ B, ?_, Finset.sdiff_sdiff_eq_self hB.1⟩
        have hc : (A₀ \ B).card = 2 * p - B.card := by
          rw [Finset.card_sdiff_of_subset hB.1, hA₀'.2.1]
        have hsum : ∑ i ∈ A₀ \ B, f i = 0 := by
          have := Finset.sum_sdiff hB.1 (f := f)
          rw [hB.2.2.2, add_zero] at this
          exact this.trans hA₀'.2.2
        exact ⟨Finset.sdiff_subset, by omega, by omega, hsum⟩
      · intro B hB
        simp only [Finset.mem_filter, Finset.mem_powerset, Shi] at hB
        have hc : (A₀ \ B).card = 2 * p - B.card := by
          rw [Finset.card_sdiff_of_subset hB.1, hA₀'.2.1]
        rw [hc]
        have hle : B.card ≤ 2 * p := (Finset.card_le_card hB.1).trans_eq hA₀'.2.1
        have heven : (-1 : ZMod p) ^ (2 * p - B.card) * (-1 : ZMod p) ^ B.card = 1 := by
          rw [← pow_add, Nat.sub_add_cancel hle, pow_mul]
          simp
        have hsq : ((-1 : ZMod p) ^ B.card) * ((-1 : ZMod p) ^ B.card) = 1 := by
          rw [← pow_add, ← two_mul, pow_mul]
          simp
        calc (-1 : ZMod p) ^ B.card
            = ((-1 : ZMod p) ^ (2 * p - B.card) * (-1 : ZMod p) ^ B.card) * (-1 : ZMod p) ^ B.card := by
              rw [heven, one_mul]
          _ = (-1 : ZMod p) ^ (2 * p - B.card) * (((-1 : ZMod p) ^ B.card) * ((-1 : ZMod p) ^ B.card)) := by
              rw [mul_assoc]
          _ = (-1 : ZMod p) ^ (2 * p - B.card) := by
              rw [hsq, mul_one]
    have h_lo_small : ∑ B ∈ Slo, (-1 : ZMod p) ^ B.card =
        ∑ B ∈ smallAll, (if B ⊆ A₀ then (-1 : ZMod p) ^ B.card else 0) := by
      rw [← Finset.sum_filter]
      congr 1
      ext B
      simp only [Finset.mem_filter, Finset.mem_powerset, Finset.mem_univ, true_and, Slo, smallAll]
      tauto
    change ∑ B ∈ Sall, (-1 : ZMod p) ^ B.card = 0 at h2cw
    rw [h_split_all, h_split_prop, h_hi_lo, h_lo_small, ← two_mul] at h2cw
    exact h2cw
  have hsumG : ∑ A₀ ∈ G, ((2 : ZMod p) + 2 * ∑ B ∈ smallAll,
      (if B ⊆ A₀ then (-1 : ZMod p) ^ B.card else 0)) = 0 :=
    Finset.sum_eq_zero fun A₀ hA₀ => hA0_eq A₀ hA₀
  have h_expand : ∑ A₀ ∈ G, ((2 : ZMod p) + 2 * ∑ B ∈ smallAll,
        (if B ⊆ A₀ then (-1 : ZMod p) ^ B.card else 0)) =
      -2 := by
    rw [Finset.sum_add_distrib, Finset.sum_const, nsmul_eq_mul, hG_card, ← Finset.mul_sum]
    rw [Finset.sum_comm]
    have hzero : ∑ B ∈ smallAll, ∑ A₀ ∈ G,
        (if B ⊆ A₀ then (-1 : ZMod p) ^ B.card else 0) = 0 := by
      refine Finset.sum_eq_zero fun B hB => ?_
      rw [← Finset.sum_filter, Finset.sum_const, nsmul_eq_mul]
      have hB' := Finset.mem_filter.mp hB
      rw [hsub_cong B hB'.2.1 hB'.2.2.1, zero_mul]
    rw [hzero, mul_zero, add_zero]
    ring
  rw [h_expand] at hsumG
  have h2_zero : (2 : ZMod p) = 0 := by
    simpa [neg_eq_zero] using hsumG
  have hdvd2 : p ∣ 2 := (ZMod.natCast_eq_zero_iff 2 p).mp (by simpa using h2_zero)
  have hle2 := Nat.le_of_dvd (by decide) hdvd2
  omega

private lemma extract_disjoint_kemnitz {a : ℕ} (_ha : 1 ≤ a)
    (hkA : ∀ f : Fin (4 * a - 3) → ZMod a × ZMod a,
      ∃ s : Finset (Fin (4 * a - 3)), s.card = a ∧ ∑ i ∈ s, f i = 0)
    {N : ℕ} (f : Fin N → ZMod a × ZMod a) :
    ∀ (m : ℕ) (R : Finset (Fin N)),
      (m = 0 ∨ 4 * a - 3 + (m - 1) * a ≤ R.card) →
      ∃ g : Fin m → Finset (Fin N),
        (∀ j, g j ⊆ R ∧ (g j).card = a ∧ ∑ i ∈ g j, f i = 0) ∧
        (Set.univ : Set (Fin m)).PairwiseDisjoint g := by
  intro m
  induction m with
  | zero =>
    intro R _
    exact ⟨Fin.elim0, fun j => Fin.elim0 j, fun i => Fin.elim0 i⟩
  | succ m ih =>
    intro R hR
    have hR_le : 4 * a - 3 + m * a ≤ R.card := by
      rcases hR with h0 | hle
      · omega
      · simpa using hle
    have h4a_le : 4 * a - 3 ≤ R.card := by omega
    let eqR := R.equivFin
    let e : Fin (4 * a - 3) ↪ Fin N :=
      ⟨fun k => (eqR.symm ⟨k.1, k.2.trans_le h4a_le⟩).1, fun k₁ k₂ h => by
        have := Subtype.ext h
        have h' := eqR.symm.injective this
        exact Fin.ext (by simpa using congrArg Fin.val h')⟩
    obtain ⟨s₀, hs₀_card, hs₀_sum⟩ := hkA (fun k => f (e k))
    let s := s₀.map e
    have hs_sub : s ⊆ R := by
      intro x hx
      rcases Finset.mem_map.mp hx with ⟨k, _, rfl⟩
      exact (eqR.symm ⟨k.1, k.2.trans_le h4a_le⟩).2
    have hs_card : s.card = a := by
      rw [Finset.card_map, hs₀_card]
    have hs_sum : ∑ i ∈ s, f i = 0 := by
      rw [Finset.sum_map]
      exact hs₀_sum
    have hrem : m = 0 ∨ 4 * a - 3 + (m - 1) * a ≤ (R \ s).card := by
      by_cases hm : m = 0
      · exact Or.inl hm
      · right
        rw [Finset.card_sdiff_of_subset hs_sub, hs_card]
        have hm1 : m = (m - 1) + 1 := by omega
        rw [hm1, add_mul, one_mul] at hR_le
        omega
    obtain ⟨g, hg_prop, hg_disj⟩ := ih (R \ s) hrem
    refine ⟨Fin.cons s g, ?_, ?_⟩
    · intro j
      refine Fin.cases ?_ ?_ j
      · exact ⟨hs_sub, hs_card, hs_sum⟩
      · intro k
        have hgk := hg_prop k
        exact ⟨hgk.1.trans Finset.sdiff_subset, hgk.2⟩
    · intro i _ j _ hij
      rcases Fin.eq_zero_or_eq_succ i with rfl | ⟨i', rfl⟩ <;>
        rcases Fin.eq_zero_or_eq_succ j with rfl | ⟨j', rfl⟩
      · exact absurd rfl hij
      · change Disjoint s (g j')
        exact disjoint_sdiff_self_right.mono_right (hg_prop j').1
      · change Disjoint (g i') s
        exact disjoint_sdiff_self_left.mono_left (hg_prop i').1
      · change Disjoint (g i') (g j')
        exact hg_disj (Set.mem_univ _) (Set.mem_univ _) (fun h => hij (congrArg Fin.succ h))

private lemma kemnitz_mul {a b : ℕ} (ha : 1 ≤ a) (hb : 1 ≤ b)
    (hkA : ∀ f : Fin (4 * a - 3) → ZMod a × ZMod a,
      ∃ s : Finset (Fin (4 * a - 3)), s.card = a ∧ ∑ i ∈ s, f i = 0)
    (hkB : ∀ f : Fin (4 * b - 3) → ZMod b × ZMod b,
      ∃ s : Finset (Fin (4 * b - 3)), s.card = b ∧ ∑ i ∈ s, f i = 0)
    (f : Fin (4 * (a * b) - 3) → ZMod (a * b) × ZMod (a * b)) :
    ∃ s : Finset (Fin (4 * (a * b) - 3)), s.card = a * b ∧ ∑ i ∈ s, f i = 0 := by
  have hm_pos : 1 ≤ 4 * b - 3 := by omega
  have hR_card : 4 * a - 3 + (4 * b - 3 - 1) * a ≤ (Finset.univ : Finset (Fin (4 * (a * b) - 3))).card := by
    rw [Finset.card_univ, Fintype.card_fin]
    have h4b : 4 * b - 3 - 1 = 4 * b - 4 := by omega
    rw [h4b]
    have h4a_le : 4 * a ≤ 4 * (a * b) := by
      nlinarith
    have hmul : (4 * b - 4) * a = 4 * (a * b) - 4 * a := by
      have : 4 ≤ 4 * b := by omega
      zify [this, h4a_le]
      ring
    omega
  let f_a : Fin (4 * (a * b) - 3) → ZMod a × ZMod a :=
    fun i => (((f i).1.val : ℤ), ((f i).2.val : ℤ))
  obtain ⟨g, hg_prop, hg_disj⟩ :=
    extract_disjoint_kemnitz ha hkA f_a (4 * b - 3) Finset.univ (Or.inr hR_card)
  let q₁ : Fin (4 * b - 3) → ℤ := fun j => (∑ i ∈ g j, ((f i).1.val : ℤ)) / (a : ℤ)
  let q₂ : Fin (4 * b - 3) → ℤ := fun j => (∑ i ∈ g j, ((f i).2.val : ℤ)) / (a : ℤ)
  have hdiv₁ : ∀ j, (a : ℤ) ∣ ∑ i ∈ g j, ((f i).1.val : ℤ) := by
    intro j
    rw [← ZMod.intCast_zmod_eq_zero_iff_dvd]
    have h := congrArg Prod.fst (hg_prop j).2.2
    rw [Prod.fst_sum] at h
    simpa [f_a] using h
  have hdiv₂ : ∀ j, (a : ℤ) ∣ ∑ i ∈ g j, ((f i).2.val : ℤ) := by
    intro j
    rw [← ZMod.intCast_zmod_eq_zero_iff_dvd]
    have h := congrArg Prod.snd (hg_prop j).2.2
    rw [Prod.snd_sum] at h
    simpa [f_a] using h
  obtain ⟨t, ht_card, ht_sum⟩ := hkB (fun j => ((q₁ j : ZMod b), (q₂ j : ZMod b)))
  refine ⟨t.biUnion g, ?_, ?_⟩
  · rw [Finset.card_biUnion (fun i _ j _ hij => hg_disj (Set.mem_univ i) (Set.mem_univ j) hij)]
    calc ∑ j ∈ t, (g j).card = ∑ _j ∈ t, a := Finset.sum_congr rfl fun j _ => (hg_prop j).2.1
      _ = t.card * a := by simp
      _ = a * b := by rw [ht_card, mul_comm]
  · have hsum_x : (∑ i ∈ t.biUnion g, (f i).1) = 0 := by
      have hb_dvd : (b : ℤ) ∣ ∑ j ∈ t, q₁ j := by
        rw [← ZMod.intCast_zmod_eq_zero_iff_dvd]
        have h := congrArg Prod.fst ht_sum
        rw [Prod.fst_sum] at h
        simpa using h
      obtain ⟨k, hk⟩ := hb_dvd
      have hcast : (∑ i ∈ t.biUnion g, (f i).1) =
          (((∑ i ∈ t.biUnion g, ((f i).1.val : ℤ)) : ℤ) : ZMod (a * b)) := by
        push_cast
        refine Finset.sum_congr rfl fun i _ => ?_
        have : NeZero (a * b) := ⟨by nlinarith⟩
        rw [ZMod.natCast_zmod_val]
      rw [hcast, ZMod.intCast_zmod_eq_zero_iff_dvd]
      rw [Finset.sum_biUnion (fun i _ j _ hij => hg_disj (Set.mem_univ i) (Set.mem_univ j) hij)]
      have hsum_q : ∑ j ∈ t, ∑ i ∈ g j, ((f i).1.val : ℤ) =
          (a : ℤ) * ∑ j ∈ t, q₁ j := by
        rw [Finset.mul_sum]
        refine Finset.sum_congr rfl fun j _ => ?_
        exact (Int.mul_ediv_cancel' (hdiv₁ j)).symm
      rw [hsum_q, hk]
      refine ⟨k, ?_⟩
      push_cast
      ring
    have hsum_y : (∑ i ∈ t.biUnion g, (f i).2) = 0 := by
      have hb_dvd : (b : ℤ) ∣ ∑ j ∈ t, q₂ j := by
        rw [← ZMod.intCast_zmod_eq_zero_iff_dvd]
        have h := congrArg Prod.snd ht_sum
        rw [Prod.snd_sum] at h
        simpa using h
      obtain ⟨k, hk⟩ := hb_dvd
      have hcast : (∑ i ∈ t.biUnion g, (f i).2) =
          (((∑ i ∈ t.biUnion g, ((f i).2.val : ℤ)) : ℤ) : ZMod (a * b)) := by
        push_cast
        refine Finset.sum_congr rfl fun i _ => ?_
        have : NeZero (a * b) := ⟨by nlinarith⟩
        rw [ZMod.natCast_zmod_val]
      rw [hcast, ZMod.intCast_zmod_eq_zero_iff_dvd]
      rw [Finset.sum_biUnion (fun i _ j _ hij => hg_disj (Set.mem_univ i) (Set.mem_univ j) hij)]
      have hsum_q : ∑ j ∈ t, ∑ i ∈ g j, ((f i).2.val : ℤ) =
          (a : ℤ) * ∑ j ∈ t, q₂ j := by
        rw [Finset.mul_sum]
        refine Finset.sum_congr rfl fun j _ => ?_
        exact (Int.mul_ediv_cancel' (hdiv₂ j)).symm
      rw [hsum_q, hk]
      refine ⟨k, ?_⟩
      push_cast
      ring
    ext
    · rw [Prod.fst_sum]; exact hsum_x
    · rw [Prod.snd_sum]; exact hsum_y

theorem problem8 (n : ℕ) (hn : 1 ≤ n)
    (f : Fin (4 * n - 3) → ZMod n × ZMod n) :
    ∃ s : Finset (Fin (4 * n - 3)),
      s.card = n ∧ ∑ i ∈ s, f i = 0 := by
  induction n using Nat.prime_composite_induction with
  | zero => omega
  | one =>
    refine ⟨Finset.univ, by simp, ?_⟩
    exact Subsingleton.elim _ _
  | prime p hp =>
    by_cases hp2 : p = 2
    · subst hp2
      have hcard : Fintype.card (ZMod 2 × ZMod 2) < Fintype.card (Fin (4 * 2 - 3)) := by
        simp [ZMod.card]
      obtain ⟨i, j, hij, hfeq⟩ := Fintype.exists_ne_map_eq_of_card_lt f hcard
      refine ⟨{i, j}, Finset.card_pair hij, ?_⟩
      rw [Finset.sum_pair hij, hfeq]
      ext
      · change (f j).1 + (f j).1 = 0
        rw [← two_mul]
        have h2 : (2 : ZMod 2) = 0 := by decide
        rw [h2, zero_mul]
      · change (f j).2 + (f j).2 = 0
        rw [← two_mul]
        have h2 : (2 : ZMod 2) = 0 := by decide
        rw [h2, zero_mul]
    · exact kemnitz_odd_prime hp hp2 f
  | composite a ha ihA b hb ihB =>
    exact kemnitz_mul (by omega) (by omega) (ihA (by omega)) (ihB (by omega)) f
