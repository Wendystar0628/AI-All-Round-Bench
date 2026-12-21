import Mathlib.Algebra.MvPolynomial.Degrees
import Mathlib.Data.Nat.Choose.Lucas
import Mathlib.Data.ZMod.Basic
import Mathlib.FieldTheory.Finite.Basic
import Mathlib.Data.Fintype.Pigeonhole
import Mathlib.Data.Finset.Powerset
import Mathlib.Tactic.LinearCombination

open Finset MvPolynomial

namespace Problem8Aux

/-- Evaluate a multivariate polynomial at the indicator vector of a `Finset`. -/
noncomputable def evalInd {α R : Type*} [DecidableEq α] [CommRing R]
    (I : Finset α) (P : MvPolynomial α R) : R :=
  MvPolynomial.eval (fun i => if i ∈ I then (1 : R) else 0) P

/-- Key finite-difference vanishing lemma on `{0, 1}^α`:
for any polynomial `P` of total degree `< |α|`, the alternating sum of `evalInd I P` over all
subsets `I ⊆ α` is `0`. -/
lemma sum_neg_one_pow_evalInd_eq_zero {α R : Type*} [Fintype α] [DecidableEq α] [CommRing R]
    (P : MvPolynomial α R) (hdeg : P.totalDegree < Fintype.card α) :
    ∑ I : Finset α, (-1 : R) ^ I.card * evalInd I P = 0 := by
  have hmono : ∀ d : α →₀ ℕ, d ∈ P.support →
      ∑ I : Finset α, (-1 : R) ^ I.card * evalInd I (monomial d (P.coeff d)) = 0 := by
    intro d hd
    have hlt : P.totalDegree < 1 * Fintype.card α := by simpa using hdeg
    obtain ⟨k, hk⟩ := MvPolynomial.exists_degree_lt P 1 hlt hd
    have hdk : d k = 0 := Nat.lt_one_iff.mp hk
    have hk_notMem : k ∉ d.support := Finsupp.notMem_support_iff.mpr hdk
    set S₀ : Finset (Finset α) := Finset.univ.filter (fun I => k ∉ I)
    set S₁ : Finset (Finset α) := Finset.univ.filter (fun I => k ∈ I)
    have hdisj : Disjoint S₀ S₁ := by
      rw [Finset.disjoint_filter]
      intro I _ h1 h2; exact h1 h2
    have hunion : S₀ ∪ S₁ = Finset.univ := by
      ext I
      simp only [S₀, S₁, mem_union, mem_filter, mem_univ, true_and, iff_true]
      exact (em (k ∈ I)).symm
    have hS₁_eq : S₁ = S₀.image (insert k) := by
      ext I
      simp only [S₀, S₁, mem_filter, mem_univ, true_and, mem_image]
      constructor
      · intro hkI
        refine ⟨I.erase k, notMem_erase k I, insert_erase hkI⟩
      · rintro ⟨J, _, rfl⟩
        exact mem_insert_self k J
    have hinj : Set.InjOn (insert k) (S₀ : Set (Finset α)) := by
      intro I hI J hJ hij
      simp only [S₀, mem_coe, mem_filter, mem_univ, true_and] at hI hJ
      have := congr_arg (fun s => Finset.erase s k) hij
      simpa [erase_insert hI, erase_insert hJ] using this
    have heval_insert : ∀ I : Finset α,
        evalInd (insert k I) (monomial d (P.coeff d)) = evalInd I (monomial d (P.coeff d)) := by
      intro I
      simp only [evalInd, eval_monomial]
      congr 1
      apply Finsupp.prod_congr
      intro i hi
      have hik : i ≠ k := fun h => hk_notMem (h ▸ hi)
      simp [mem_insert, hik]
    rw [← hunion, Finset.sum_union hdisj, hS₁_eq, Finset.sum_image hinj, ← Finset.sum_add_distrib]
    apply Finset.sum_eq_zero
    intro I hI
    have hkI : k ∉ I := (mem_filter.mp hI).2
    rw [heval_insert I, card_insert_of_notMem hkI, pow_succ]
    ring
  have hP : P = ∑ d ∈ P.support, monomial d (P.coeff d) := P.as_sum
  conv_lhs =>
    arg 2; ext I
    rw [hP, evalInd, map_sum, Finset.mul_sum]
  rw [Finset.sum_comm]
  apply Finset.sum_eq_zero
  intro d hd
  exact hmono d hd

/-- Indicator polynomial in `MvPolynomial α (ZMod p)` for `∑ i ∈ I, g i = 0 ∧ p ∣ I.card`. -/
noncomputable def polyQ₁ {α : Type*} [Fintype α] (p : ℕ) (g : α → ZMod p × ZMod p) :
    MvPolynomial α (ZMod p) :=
  (1 - (∑ i : α, C (g i).1 * X i) ^ (p - 1)) *
  (1 - (∑ i : α, C (g i).2 * X i) ^ (p - 1)) *
  (1 - (∑ i : α, (X i : MvPolynomial α (ZMod p))) ^ (p - 1))

/-- Elementary symmetric polynomial of degree `p` in `MvPolynomial α (ZMod p)`. -/
noncomputable def polyEp {α : Type*} [Fintype α] [DecidableEq α] (p : ℕ) :
    MvPolynomial α (ZMod p) :=
  ∑ J ∈ (Finset.univ : Finset α).powersetCard p, ∏ j ∈ J, (X j : MvPolynomial α (ZMod p))

lemma totalDegree_one_sub_pow_le {α : Type*} (p : ℕ) [Fact p.Prime]
    (L : MvPolynomial α (ZMod p)) (hL : L.totalDegree ≤ 1) :
    (1 - L ^ (p - 1)).totalDegree ≤ p - 1 := by
  rw [sub_eq_add_neg, ← neg_one_smul (ZMod p) (L ^ (p - 1))]
  refine (MvPolynomial.totalDegree_add _ _).trans (max_le ?_ ?_)
  · simp
  · calc ((-1 : ZMod p) • L ^ (p - 1)).totalDegree ≤ (L ^ (p - 1)).totalDegree :=
          MvPolynomial.totalDegree_smul_le _ _
      _ ≤ (p - 1) * L.totalDegree := MvPolynomial.totalDegree_pow L (p - 1)
      _ ≤ (p - 1) * 1 := Nat.mul_le_mul_left _ hL
      _ = p - 1 := mul_one _

lemma totalDegree_linear_le {α : Type*} [Fintype α] (p : ℕ) [Fact p.Prime] (c : α → ZMod p) :
    (∑ i : α, C (c i) * (X i : MvPolynomial α (ZMod p))).totalDegree ≤ 1 := by
  refine MvPolynomial.totalDegree_finsetSum_le fun i _ => ?_
  calc (C (c i) * (X i : MvPolynomial α (ZMod p))).totalDegree
      ≤ (C (c i) : MvPolynomial α (ZMod p)).totalDegree + (X i : MvPolynomial α (ZMod p)).totalDegree :=
        MvPolynomial.totalDegree_mul _ _
    _ = 0 + 1 := by rw [MvPolynomial.totalDegree_C, MvPolynomial.totalDegree_X]
    _ = 1 := zero_add 1

lemma totalDegree_polyQ₁_le {α : Type*} [Fintype α] (p : ℕ) [Fact p.Prime]
    (g : α → ZMod p × ZMod p) :
    (polyQ₁ p g).totalDegree ≤ 3 * (p - 1) := by
  have h1 : (1 - (∑ i : α, C (g i).1 * (X i : MvPolynomial α (ZMod p))) ^ (p - 1)).totalDegree ≤ p - 1 :=
    totalDegree_one_sub_pow_le p _ (totalDegree_linear_le p (fun i => (g i).1))
  have h2 : (1 - (∑ i : α, C (g i).2 * (X i : MvPolynomial α (ZMod p))) ^ (p - 1)).totalDegree ≤ p - 1 :=
    totalDegree_one_sub_pow_le p _ (totalDegree_linear_le p (fun i => (g i).2))
  have h3 : (1 - (∑ i : α, (X i : MvPolynomial α (ZMod p))) ^ (p - 1)).totalDegree ≤ p - 1 := by
    refine totalDegree_one_sub_pow_le p _ ?_
    have := totalDegree_linear_le (α := α) p (fun _ => (1 : ZMod p))
    simpa only [map_one, one_mul] using this
  dsimp [polyQ₁]
  calc ((1 - (∑ i : α, C (g i).1 * X i) ^ (p - 1)) *
        (1 - (∑ i : α, C (g i).2 * X i) ^ (p - 1)) *
        (1 - (∑ i : α, (X i : MvPolynomial α (ZMod p))) ^ (p - 1))).totalDegree
      ≤ ((1 - (∑ i : α, C (g i).1 * X i) ^ (p - 1)) *
          (1 - (∑ i : α, C (g i).2 * X i) ^ (p - 1))).totalDegree +
        (1 - (∑ i : α, (X i : MvPolynomial α (ZMod p))) ^ (p - 1)).totalDegree :=
        MvPolynomial.totalDegree_mul _ _
    _ ≤ ((1 - (∑ i : α, C (g i).1 * X i) ^ (p - 1)).totalDegree +
          (1 - (∑ i : α, C (g i).2 * X i) ^ (p - 1)).totalDegree) +
        (1 - (∑ i : α, (X i : MvPolynomial α (ZMod p))) ^ (p - 1)).totalDegree :=
        Nat.add_le_add_right (MvPolynomial.totalDegree_mul _ _) _
    _ ≤ (p - 1) + (p - 1) + (p - 1) := by omega
    _ = 3 * (p - 1) := by omega

lemma totalDegree_polyEp_le {α : Type*} [Fintype α] [DecidableEq α] (p : ℕ) [Fact p.Prime] :
    (polyEp (α := α) p).totalDegree ≤ p := by
  dsimp [polyEp]
  refine MvPolynomial.totalDegree_finsetSum_le fun J hJ => ?_
  have hJcard : J.card = p := (mem_powersetCard.mp hJ).2
  calc (∏ j ∈ J, (X j : MvPolynomial α (ZMod p))).totalDegree
      ≤ ∑ j ∈ J, (X j : MvPolynomial α (ZMod p)).totalDegree :=
        MvPolynomial.totalDegree_finsetProd J _
    _ = ∑ _j ∈ J, 1 := Finset.sum_congr rfl fun j _ => MvPolynomial.totalDegree_X j
    _ = J.card := by simp
    _ = p := hJcard

lemma one_sub_pow_pred_zmod {p : ℕ} [Fact p.Prime] (a : ZMod p) :
    (1 : ZMod p) - a ^ (p - 1) = if a = 0 then 1 else 0 := by
  have hp : p.Prime := Fact.out
  by_cases ha : a = 0
  · subst ha
    have hne : p - 1 ≠ 0 := by have := hp.two_le; omega
    simp [zero_pow hne]
  · simp only [ha, ↓reduceIte]
    rw [ZMod.pow_card_sub_one_eq_one ha, sub_self]

lemma evalInd_polyQ₁ {α : Type*} [Fintype α] [DecidableEq α] (p : ℕ) [Fact p.Prime]
    (g : α → ZMod p × ZMod p) (I : Finset α) :
    evalInd I (polyQ₁ p g) = if (∑ i ∈ I, g i = 0 ∧ p ∣ I.card) then 1 else 0 := by
  have hX : evalInd I (∑ i : α, C (g i).1 * (X i : MvPolynomial α (ZMod p))) = ∑ i ∈ I, (g i).1 := by
    simp only [evalInd, map_sum, map_mul, eval_C, eval_X, mul_ite, mul_one, mul_zero,
      Finset.sum_ite_mem, Finset.univ_inter]
  have hY : evalInd I (∑ i : α, C (g i).2 * (X i : MvPolynomial α (ZMod p))) = ∑ i ∈ I, (g i).2 := by
    simp only [evalInd, map_sum, map_mul, eval_C, eval_X, mul_ite, mul_one, mul_zero,
      Finset.sum_ite_mem, Finset.univ_inter]
  have hS : evalInd I (∑ i : α, (X i : MvPolynomial α (ZMod p))) = (I.card : ZMod p) := by
    simp only [evalInd, map_sum, eval_X, Finset.sum_ite_mem, Finset.univ_inter,
      Finset.sum_const, nsmul_eq_mul, mul_one]
  dsimp [polyQ₁]
  simp only [evalInd, map_mul, map_sub, map_one, map_pow] at *
  rw [hX, hY, hS, one_sub_pow_pred_zmod, one_sub_pow_pred_zmod, one_sub_pow_pred_zmod]
  have hpair : (∑ i ∈ I, g i = 0) ↔ (∑ i ∈ I, (g i).1 = 0 ∧ ∑ i ∈ I, (g i).2 = 0) := by
    rw [Prod.ext_iff, Prod.fst_sum, Prod.snd_sum, Prod.fst_zero, Prod.snd_zero]
  have hdiv : ((I.card : ZMod p) = 0) ↔ p ∣ I.card := ZMod.natCast_eq_zero_iff I.card p
  by_cases h1 : ∑ i ∈ I, (g i).1 = 0 <;>
  by_cases h2 : ∑ i ∈ I, (g i).2 = 0 <;>
  by_cases h3 : (I.card : ZMod p) = 0 <;>
  simp_all

lemma evalInd_polyEp {α : Type*} [Fintype α] [DecidableEq α] (p : ℕ) [Fact p.Prime] (I : Finset α) :
    evalInd I (polyEp (α := α) p) = (I.card.choose p : ZMod p) := by
  dsimp [polyEp]
  simp only [evalInd, map_sum, map_prod, eval_X]
  have hprod : ∀ J : Finset α,
      (∏ j ∈ J, if j ∈ I then (1 : ZMod p) else 0) = if J ⊆ I then 1 else 0 := by
    intro J
    by_cases hsub : J ⊆ I
    · simp only [hsub, ↓reduceIte]
      apply Finset.prod_eq_one
      intro j hj
      simp [hsub hj]
    · simp only [hsub, ↓reduceIte]
      rw [Finset.not_subset] at hsub
      obtain ⟨j₀, hj₀J, hj₀I⟩ := hsub
      exact Finset.prod_eq_zero hj₀J (by simp [hj₀I])
  simp_rw [hprod]
  rw [Finset.sum_boole]
  have hfilt : ((Finset.univ : Finset α).powersetCard p).filter (fun J => J ⊆ I) = I.powersetCard p := by
    ext J
    simp only [mem_filter, mem_powersetCard, subset_univ, true_and, and_comm]
  rw [hfilt, Finset.card_powersetCard]

/-- Count of `k`-element subsets of `B` with zero sum under `g`. -/
def countZSOn {α : Type*} [DecidableEq α] {p : ℕ}
    (g : α → ZMod p × ZMod p) (B : Finset α) (k : ℕ) : ℕ :=
  ((B.powersetCard k).filter (fun I => ∑ i ∈ I, g i = 0)).card

/-- Count of `k`-element subsets of `α` with zero sum under `g`. -/
def countZS {α : Type*} [Fintype α] [DecidableEq α] {p : ℕ}
    (g : α → ZMod p × ZMod p) (k : ℕ) : ℕ :=
  countZSOn g Finset.univ k

lemma countZS_zero {α : Type*} [Fintype α] [DecidableEq α] {p : ℕ} (g : α → ZMod p × ZMod p) :
    countZS g 0 = 1 := by
  simp [countZS, countZSOn, Finset.powersetCard_zero, Finset.filter_singleton]

lemma neg_one_pow_mul_prime {p : ℕ} (hp2 : 2 < p) (hp : p.Prime) (k : ℕ) :
    (-1 : ZMod p) ^ (k * p) = (-1 : ZMod p) ^ k := by
  have hodd : Odd p := hp.odd_of_ne_two (by omega)
  rw [mul_comm, pow_mul, hodd.neg_one_pow]

/-- First Chevalley–Warning congruence: for odd prime `p` and `3p - 2 ≤ |α| < 4p`,
`1 - N(p) + N(2p) - N(3p) = 0` in `ZMod p`. -/
lemma cw_congr1 {α : Type*} [Fintype α] [DecidableEq α] {p : ℕ} [Fact p.Prime] (hp2 : 2 < p)
    (g : α → ZMod p × ZMod p)
    (hlo : 3 * p - 2 ≤ Fintype.card α) (hhi : Fintype.card α < 4 * p) :
    (1 : ZMod p) - (countZS g p : ZMod p) + (countZS g (2 * p) : ZMod p) -
      (countZS g (3 * p) : ZMod p) = 0 := by
  have hp : p.Prime := Fact.out
  have hdeg : (polyQ₁ p g).totalDegree < Fintype.card α := by
    have := totalDegree_polyQ₁_le p g
    omega
  have hsum := sum_neg_one_pow_evalInd_eq_zero (polyQ₁ p g) hdeg
  simp_rw [evalInd_polyQ₁, mul_ite, mul_one, mul_zero] at hsum
  rw [← Finset.sum_filter] at hsum
  -- Partition the filtered sets by `I.card / p ∈ {0, 1, 2, 3}`
  have hpart :
      ∑ I ∈ Finset.univ.filter (fun I : Finset α => ∑ i ∈ I, g i = 0 ∧ p ∣ I.card),
        (-1 : ZMod p) ^ I.card =
      ∑ k ∈ Finset.range 4, (-1 : ZMod p) ^ (k * p) * (countZS g (k * p) : ZMod p) := by
    have hbij :
        Finset.univ.filter (fun I : Finset α => ∑ i ∈ I, g i = 0 ∧ p ∣ I.card) =
        (Finset.range 4).biUnion (fun k =>
          ((Finset.univ : Finset α).powersetCard (k * p)).filter (fun I => ∑ i ∈ I, g i = 0)) := by
      ext I
      simp only [mem_filter, mem_univ, true_and, mem_biUnion, mem_range, mem_powersetCard,
        subset_univ]
      constructor
      · rintro ⟨hsum0, ⟨k, hk⟩⟩
        have hle : I.card ≤ Fintype.card α := Finset.card_le_univ I
        have hk4 : k < 4 := by nlinarith
        exact ⟨k, hk4, by rw [hk, mul_comm], hsum0⟩
      · rintro ⟨k, _, hcard, hsum0⟩
        exact ⟨hsum0, ⟨k, by rw [hcard, mul_comm]⟩⟩
    rw [hbij, Finset.sum_biUnion]
    · apply Finset.sum_congr rfl
      intro k _
      have hconst : ∀ I ∈ ((Finset.univ : Finset α).powersetCard (k * p)).filter
          (fun I => ∑ i ∈ I, g i = 0), (-1 : ZMod p) ^ I.card = (-1 : ZMod p) ^ (k * p) := by
        intro I hI
        rw [(mem_powersetCard.mp (mem_filter.mp hI).1).2]
      rw [Finset.sum_congr rfl hconst, Finset.sum_const, nsmul_eq_mul, mul_comm]
      rfl
    · intro k₁ _ k₂ _ hne
      change Disjoint _ _
      rw [Finset.disjoint_left]
      intro I hI₁ hI₂
      have hc1 := (mem_powersetCard.mp (mem_filter.mp hI₁).1).2
      have hc2 := (mem_powersetCard.mp (mem_filter.mp hI₂).1).2
      have hmul : k₁ * p = k₂ * p := hc1.symm.trans hc2
      exact hne (Nat.eq_of_mul_eq_mul_right hp.pos hmul)
  rw [hpart] at hsum
  simp only [Finset.sum_range_succ, Finset.range_zero, Finset.sum_empty, zero_add] at hsum
  simp only [neg_one_pow_mul_prime hp2 hp] at hsum
  simp only [zero_mul, one_mul, countZS_zero, Nat.cast_one] at hsum
  linear_combination hsum

/-- Second Chevalley–Warning (Rónyai) congruence: for odd prime `p` and `4p - 2 ≤ |α| < 4p`,
`-N(p) + 2 N(2p) - 3 N(3p) = 0` in `ZMod p`. -/
lemma cw_congr2 {α : Type*} [Fintype α] [DecidableEq α] {p : ℕ} [Fact p.Prime] (hp2 : 2 < p)
    (g : α → ZMod p × ZMod p)
    (hlo : 4 * p - 2 ≤ Fintype.card α) (hhi : Fintype.card α < 4 * p) :
    -(countZS g p : ZMod p) + 2 * (countZS g (2 * p) : ZMod p) -
      3 * (countZS g (3 * p) : ZMod p) = 0 := by
  have hp : p.Prime := Fact.out
  have hdeg : (polyQ₁ p g * polyEp p).totalDegree < Fintype.card α := by
    have h1 := totalDegree_polyQ₁_le p g
    have h2 := totalDegree_polyEp_le (α := α) p
    have h3 := MvPolynomial.totalDegree_mul (polyQ₁ p g) (polyEp p)
    omega
  have hsum := sum_neg_one_pow_evalInd_eq_zero (polyQ₁ p g * polyEp p) hdeg
  have heval : ∀ I : Finset α,
      evalInd I (polyQ₁ p g * polyEp p) =
        if (∑ i ∈ I, g i = 0 ∧ p ∣ I.card) then (I.card.choose p : ZMod p) else 0 := by
    intro I
    have hmul : evalInd I (polyQ₁ p g * polyEp p) = evalInd I (polyQ₁ p g) * evalInd I (polyEp p) := by
      simp [evalInd]
    rw [hmul, evalInd_polyQ₁, evalInd_polyEp]
    split_ifs <;> simp
  simp_rw [heval, mul_ite, mul_zero] at hsum
  rw [← Finset.sum_filter] at hsum
  have hpart :
      ∑ I ∈ Finset.univ.filter (fun I : Finset α => ∑ i ∈ I, g i = 0 ∧ p ∣ I.card),
        (-1 : ZMod p) ^ I.card * (I.card.choose p : ZMod p) =
      ∑ k ∈ Finset.range 4,
        (-1 : ZMod p) ^ (k * p) * ((k * p).choose p : ZMod p) * (countZS g (k * p) : ZMod p) := by
    have hbij :
        Finset.univ.filter (fun I : Finset α => ∑ i ∈ I, g i = 0 ∧ p ∣ I.card) =
        (Finset.range 4).biUnion (fun k =>
          ((Finset.univ : Finset α).powersetCard (k * p)).filter (fun I => ∑ i ∈ I, g i = 0)) := by
      ext I
      simp only [mem_filter, mem_univ, true_and, mem_biUnion, mem_range, mem_powersetCard,
        subset_univ]
      constructor
      · rintro ⟨hsum0, ⟨k, hk⟩⟩
        have hle : I.card ≤ Fintype.card α := Finset.card_le_univ I
        have hk4 : k < 4 := by nlinarith
        exact ⟨k, hk4, by rw [hk, mul_comm], hsum0⟩
      · rintro ⟨k, _, hcard, hsum0⟩
        exact ⟨hsum0, ⟨k, by rw [hcard, mul_comm]⟩⟩
    rw [hbij, Finset.sum_biUnion]
    · apply Finset.sum_congr rfl
      intro k _
      have hconst : ∀ I ∈ ((Finset.univ : Finset α).powersetCard (k * p)).filter
          (fun I => ∑ i ∈ I, g i = 0),
          (-1 : ZMod p) ^ I.card * (I.card.choose p : ZMod p) =
          (-1 : ZMod p) ^ (k * p) * ((k * p).choose p : ZMod p) := by
        intro I hI
        rw [(mem_powersetCard.mp (mem_filter.mp hI).1).2]
      rw [Finset.sum_congr rfl hconst, Finset.sum_const, nsmul_eq_mul, mul_comm]
      rfl
    · intro k₁ _ k₂ _ hne
      change Disjoint _ _
      rw [Finset.disjoint_left]
      intro I hI₁ hI₂
      have hc1 := (mem_powersetCard.mp (mem_filter.mp hI₁).1).2
      have hc2 := (mem_powersetCard.mp (mem_filter.mp hI₂).1).2
      exact hne (Nat.eq_of_mul_eq_mul_right hp.pos (hc1.symm.trans hc2))
  have hchoose : ∀ k : ℕ, ((k * p).choose p : ZMod p) = (k : ZMod p) := by
    intro k
    have hmod : Nat.choose (p * k) (p * 1) ≡ Nat.choose k 1 [MOD p] :=
      Choose.choose_mul_mul_modEq_choose_nat
    rw [mul_comm p k, mul_one, Nat.choose_one_right] at hmod
    exact (ZMod.natCast_eq_natCast_iff _ _ _).mpr hmod
  rw [hpart] at hsum
  simp only [Finset.sum_range_succ, Finset.range_zero, Finset.sum_empty, zero_add] at hsum
  simp only [neg_one_pow_mul_prime hp2 hp, hchoose] at hsum
  simp only [zero_mul, one_mul, Nat.cast_zero, Nat.cast_one, Nat.cast_ofNat] at hsum
  linear_combination hsum

/-- Restriction of `cw_congr1` to a `Finset` `B ⊆ α`. -/
lemma cw_congr1_on {α : Type*} [DecidableEq α] {p : ℕ} [Fact p.Prime] (hp2 : 2 < p)
    (g : α → ZMod p × ZMod p) (B : Finset α)
    (hlo : 3 * p - 2 ≤ B.card) (hhi : B.card < 4 * p) :
    (1 : ZMod p) - (countZSOn g B p : ZMod p) + (countZSOn g B (2 * p) : ZMod p) -
      (countZSOn g B (3 * p) : ZMod p) = 0 := by
  have hcard : Fintype.card ↥B = B.card := Fintype.card_coe B
  have hcount : ∀ k, countZS (fun x : ↥B => g x.1) k = countZSOn g B k := by
    intro k
    dsimp [countZS, countZSOn]
    refine Finset.card_bij (fun I _ => I.map (Function.Embedding.subtype _)) ?_ ?_ ?_
    · intro I hI
      simp only [mem_filter, mem_powersetCard] at hI ⊢
      refine ⟨⟨?_, by simpa using hI.1.2⟩, ?_⟩
      · intro x hx
        obtain ⟨y, _, rfl⟩ := mem_map.mp hx
        exact y.2
      · rw [Finset.sum_map]
        exact hI.2
    · intro I₁ _ I₂ _ h
      exact Finset.map_injective _ h
    · intro J hJ
      simp only [mem_filter, mem_powersetCard] at hJ
      let emb : ↥J ↪ ↥B := ⟨fun x => ⟨x.1, hJ.1.1 x.2⟩, fun a b h => by
        apply Subtype.ext
        exact congr_arg (Subtype.val : ↥B → α) h⟩
      refine ⟨J.attach.map emb, ?_, ?_⟩
      · simp only [mem_filter, mem_powersetCard]
        refine ⟨⟨Finset.subset_univ _, by simp [hJ.1.2]⟩, ?_⟩
        rw [Finset.sum_map]
        have hsum : ∑ x ∈ J.attach, g (emb x).1 = ∑ x ∈ J.attach, g x.1 :=
          Finset.sum_congr rfl fun _ _ => rfl
        rw [hsum, Finset.sum_attach J g]
        exact hJ.2
      · ext x
        simp only [mem_map, Function.Embedding.subtype_apply, mem_attach, true_and, Subtype.exists]
        constructor
        · rintro ⟨a, ha, ⟨b, hb, hba⟩, rfl⟩
          have : b = a := congr_arg Subtype.val hba
          exact this ▸ hb
        · intro hx
          exact ⟨x, hJ.1.1 hx, ⟨x, hx, rfl⟩, rfl⟩
  have h := cw_congr1 (α := ↥B) hp2 (fun x : ↥B => g x.1) (by omega) (by omega)
  simpa only [hcount] using h

/-- Kemnitz's conjecture for an odd prime `p`. -/
lemma problem8_odd_prime (p : ℕ) [Fact p.Prime] (hp2 : 2 < p)
    (f : Fin (4 * p - 3) → ZMod p × ZMod p) :
    ∃ s : Finset (Fin (4 * p - 3)), s.card = p ∧ ∑ i ∈ s, f i = 0 := by
  have hp : p.Prime := Fact.out
  by_contra hno
  push Not at hno
  -- Step 0: No subset of size `p` has zero sum.
  have hp_zero : ∀ B : Finset (Fin (4 * p - 3)), countZSOn f B p = 0 := by
    intro B
    rw [countZSOn, Finset.card_eq_zero, Finset.filter_eq_empty_iff]
    intro I hI
    exact hno I (mem_powersetCard.mp hI).2
  -- Step 1: No subset of size `3p` has zero sum.
  have h3p_no : ∀ C : Finset (Fin (4 * p - 3)), C.card = 3 * p → ∑ i ∈ C, f i ≠ 0 := by
    intro C hCcard hCsum
    -- Every `2p`-subset of `C` has nonzero sum (else its complement in `C` has size `p` and sum `0`).
    have hC2p : countZSOn f C (2 * p) = 0 := by
      rw [countZSOn, Finset.card_eq_zero, Finset.filter_eq_empty_iff]
      intro I hI hIsum
      have ⟨hIC, hIcard⟩ := mem_powersetCard.mp hI
      have hcomp_card : (C \ I).card = p := by
        rw [Finset.card_sdiff, Finset.inter_eq_left.mpr hIC, hCcard, hIcard]; omega
      have hcomp_sum : ∑ i ∈ C \ I, f i = 0 := by
        have hadd := Finset.sum_sdiff hIC (f := f)
        rw [hIsum, hCsum, add_zero] at hadd
        exact hadd
      exact hno (C \ I) hcomp_card hcomp_sum
    -- Pick a subset `B ⊆ C` of size `3p - 2`.
    obtain ⟨B, hBC, hBcard⟩ := Finset.exists_subset_card_eq (show 3 * p - 2 ≤ C.card by omega)
    have hB2p : countZSOn f B (2 * p) = 0 := by
      have hle : countZSOn f B (2 * p) ≤ countZSOn f C (2 * p) := by
        apply Finset.card_le_card
        exact Finset.filter_subset_filter _ (Finset.powersetCard_mono hBC)
      omega
    have hB3p : countZSOn f B (3 * p) = 0 := by
      rw [countZSOn, Finset.card_eq_zero, Finset.filter_eq_empty_iff]
      intro I hI
      have hle := Finset.card_le_card (mem_powersetCard.mp hI).1
      have hIcard := (mem_powersetCard.mp hI).2
      omega
    have hcw := cw_congr1_on hp2 f B (by omega) (by omega)
    rw [hp_zero B, hB2p, hB3p] at hcw
    simp only [Nat.cast_zero, sub_zero, add_zero] at hcw
    exact one_ne_zero hcw
  have h3p_zero : ∀ B : Finset (Fin (4 * p - 3)), countZSOn f B (3 * p) = 0 := by
    intro B
    rw [countZSOn, Finset.card_eq_zero, Finset.filter_eq_empty_iff]
    intro I hI
    exact h3p_no I (mem_powersetCard.mp hI).2
  -- Step 2: For every `B` with `3p - 2 ≤ B.card`, `countZSOn f B (2p) = -1` in `ZMod p`.
  have h2p_neg_one : ∀ B : Finset (Fin (4 * p - 3)), 3 * p - 2 ≤ B.card →
      (countZSOn f B (2 * p) : ZMod p) = -1 := by
    intro B hBlo
    have hBhi : B.card < 4 * p := by
      have hle : B.card ≤ Fintype.card (Fin (4 * p - 3)) := Finset.card_le_univ B
      rw [Fintype.card_fin] at hle
      omega
    have hcw := cw_congr1_on hp2 f B hBlo hBhi
    rw [hp_zero B, h3p_zero B] at hcw
    simp only [Nat.cast_zero, sub_zero] at hcw
    linear_combination hcw
  -- Step 3: Double-counting nested zero-sum pairs `(J, K)` with `|J| = p - 1`, `|K| = 3p - 1`.
  set A₁ : Finset (Finset (Fin (4 * p - 3))) :=
    ((Finset.univ : Finset (Fin (4 * p - 3))).powersetCard (p - 1)).filter (fun J => ∑ i ∈ J, f i = 0)
  set A₃ : Finset (Finset (Fin (4 * p - 3))) :=
    ((Finset.univ : Finset (Fin (4 * p - 3))).powersetCard (3 * p - 1)).filter (fun K => ∑ i ∈ K, f i = 0)
  have hdouble_nat :
      ∑ J ∈ A₁, countZSOn f (Finset.univ \ J) (2 * p) = ∑ K ∈ A₃, countZSOn f K (2 * p) := by
    have hL :
        ∑ J ∈ A₁, countZSOn f (Finset.univ \ J) (2 * p) =
        ((A₁ ×ˢ A₃).filter (fun p => p.1 ⊆ p.2)).card := by
      rw [Finset.card_filter, Finset.sum_product]
      apply Finset.sum_congr rfl
      intro J hJ
      have hJcard : J.card = p - 1 := (mem_powersetCard.mp (mem_filter.mp hJ).1).2
      have hJsum : ∑ i ∈ J, f i = 0 := (mem_filter.mp hJ).2
      rw [← Finset.card_filter]
      dsimp [countZSOn]
      refine Finset.card_bij (fun I _ => J ∪ I) ?_ ?_ ?_
      · intro I hI
        simp only [mem_filter, mem_powersetCard] at hI ⊢
        have hdisj : Disjoint J I := Finset.disjoint_left.mpr fun x hxJ hxI =>
          (mem_sdiff.mp (hI.1.1 hxI)).2 hxJ
        refine ⟨?_, Finset.subset_union_left⟩
        simp only [A₃, mem_filter, mem_powersetCard, subset_univ, true_and]
        refine ⟨by rw [Finset.card_union_of_disjoint hdisj, hJcard, hI.1.2]; omega, ?_⟩
        rw [Finset.sum_union hdisj, hJsum, hI.2, zero_add]
      · intro I₁ hI₁ I₂ hI₂ hEq
        have hd1 : Disjoint J I₁ := Finset.disjoint_left.mpr fun x hxJ hxI =>
          (mem_sdiff.mp ((mem_powersetCard.mp (mem_filter.mp hI₁).1).1 hxI)).2 hxJ
        have hd2 : Disjoint J I₂ := Finset.disjoint_left.mpr fun x hxJ hxI =>
          (mem_sdiff.mp ((mem_powersetCard.mp (mem_filter.mp hI₂).1).1 hxI)).2 hxJ
        have h := congr_arg (fun s => s \ J) hEq
        simpa [Finset.union_sdiff_cancel_left hd1, Finset.union_sdiff_cancel_left hd2] using h
      · intro K hK
        simp only [mem_filter, A₃, mem_powersetCard, subset_univ, true_and] at hK
        obtain ⟨⟨hKcard, hKsum⟩, hJK⟩ := hK
        refine ⟨K \ J, ?_, Finset.union_sdiff_of_subset hJK⟩
        simp only [mem_filter, mem_powersetCard]
        refine ⟨⟨Finset.sdiff_subset_sdiff (subset_univ K) Subset.rfl, ?_⟩, ?_⟩
        · rw [Finset.card_sdiff, Finset.inter_eq_left.mpr hJK, hKcard, hJcard]; omega
        · have hadd := Finset.sum_sdiff hJK (f := f)
          rw [hJsum, hKsum, add_zero] at hadd
          exact hadd
    have hR :
        ∑ K ∈ A₃, countZSOn f K (2 * p) =
        ((A₁ ×ˢ A₃).filter (fun p => p.1 ⊆ p.2)).card := by
      rw [Finset.card_filter, Finset.sum_product_right]
      apply Finset.sum_congr rfl
      intro K hK
      have hKcard : K.card = 3 * p - 1 := (mem_powersetCard.mp (mem_filter.mp hK).1).2
      have hKsum : ∑ i ∈ K, f i = 0 := (mem_filter.mp hK).2
      rw [← Finset.card_filter]
      dsimp [countZSOn]
      refine Finset.card_bij (fun I _ => K \ I) ?_ ?_ ?_
      · intro I hI
        simp only [mem_filter, mem_powersetCard] at hI ⊢
        refine ⟨?_, Finset.sdiff_subset⟩
        simp only [A₁, mem_filter, mem_powersetCard, subset_univ, true_and]
        refine ⟨by rw [Finset.card_sdiff, Finset.inter_eq_left.mpr hI.1.1, hKcard, hI.1.2]; omega, ?_⟩
        have hadd := Finset.sum_sdiff hI.1.1 (f := f)
        rw [hI.2, hKsum, add_zero] at hadd
        exact hadd
      · intro I₁ hI₁ I₂ hI₂ hEq
        have hsub1 := (mem_powersetCard.mp (mem_filter.mp hI₁).1).1
        have hsub2 := (mem_powersetCard.mp (mem_filter.mp hI₂).1).1
        have h := congr_arg (fun s => K \ s) hEq
        simpa [Finset.sdiff_sdiff_eq_self hsub1, Finset.sdiff_sdiff_eq_self hsub2] using h
      · intro J hJ
        simp only [mem_filter, A₁, mem_powersetCard, subset_univ, true_and] at hJ
        obtain ⟨⟨hJcard, hJsum⟩, hJK⟩ := hJ
        refine ⟨K \ J, ?_, Finset.sdiff_sdiff_eq_self hJK⟩
        simp only [mem_filter, mem_powersetCard]
        refine ⟨⟨Finset.sdiff_subset, by rw [Finset.card_sdiff, Finset.inter_eq_left.mpr hJK, hKcard, hJcard]; omega⟩, ?_⟩
        have hadd := Finset.sum_sdiff hJK (f := f)
        rw [hJsum, hKsum, add_zero] at hadd
        exact hadd
    rw [hL, hR]
  have hdouble_mod : (A₁.card : ZMod p) = (A₃.card : ZMod p) := by
    have hcast : ((∑ J ∈ A₁, countZSOn f (Finset.univ \ J) (2 * p) : ℕ) : ZMod p) =
        ((∑ K ∈ A₃, countZSOn f K (2 * p) : ℕ) : ZMod p) := congr_arg Nat.cast hdouble_nat
    push_cast at hcast
    have hL : ∑ J ∈ A₁, (countZSOn f (Finset.univ \ J) (2 * p) : ZMod p) = -(A₁.card : ZMod p) := by
      have hterm : ∀ J ∈ A₁, (countZSOn f (Finset.univ \ J) (2 * p) : ZMod p) = -1 := by
        intro J hJ
        have hJcard : J.card = p - 1 := (mem_powersetCard.mp (mem_filter.mp hJ).1).2
        apply h2p_neg_one
        rw [Finset.card_sdiff, Finset.inter_eq_left.mpr (subset_univ J), Finset.card_univ, Fintype.card_fin, hJcard]
        omega
      rw [Finset.sum_congr rfl hterm, Finset.sum_const, nsmul_eq_mul, mul_neg_one]
    have hR : ∑ K ∈ A₃, (countZSOn f K (2 * p) : ZMod p) = -(A₃.card : ZMod p) := by
      have hterm : ∀ K ∈ A₃, (countZSOn f K (2 * p) : ZMod p) = -1 := by
        intro K hK
        have hKcard : K.card = 3 * p - 1 := (mem_powersetCard.mp (mem_filter.mp hK).1).2
        apply h2p_neg_one
        omega
      rw [Finset.sum_congr rfl hterm, Finset.sum_const, nsmul_eq_mul, mul_neg_one]
    rw [hL, hR] at hcast
    exact neg_inj.mp hcast
  -- Step 4: Append one zero element `none ↦ 0` to get `Option (Fin (4p - 3))` of size `4p - 2`,
  -- and apply both `cw_congr1` and `cw_congr2`.
  let f' : Option (Fin (4 * p - 3)) → ZMod p × ZMod p := fun o =>
    match o with
    | none => 0
    | some i => f i
  have hcard_opt : Fintype.card (Option (Fin (4 * p - 3))) = 4 * p - 2 := by
    rw [Fintype.card_option, Fintype.card_fin]
    omega
  have hE1 := cw_congr1 hp2 f' (by omega) (by omega)
  have hE2 := cw_congr2 hp2 f' (by omega) (by omega)
  have hdiff : (countZS f' p : ZMod p) - (countZS f' (3 * p) : ZMod p) = 2 := by
    linear_combination hE2 - 2 * hE1
  -- Relate `countZS f' k` to `countZSOn f univ k + countZSOn f univ (k - 1)`.
  have hsplit : ∀ k : ℕ, 1 ≤ k →
      countZS f' k = countZSOn f Finset.univ k + countZSOn f Finset.univ (k - 1) := by
    intro k hk
    dsimp [countZS, countZSOn]
    set S : Finset (Finset (Option (Fin (4 * p - 3)))) :=
      ((Finset.univ : Finset (Option (Fin (4 * p - 3)))).powersetCard k).filter
        (fun I => ∑ o ∈ I, f' o = 0)
    set S₀ := S.filter (fun I => none ∉ I)
    set S₁ := S.filter (fun I => none ∈ I)
    have hS_union : S = S₀ ∪ S₁ := by
      ext I
      simp only [S₀, S₁, mem_union, mem_filter]
      tauto
    have hS_disj : Disjoint S₀ S₁ := by
      rw [Finset.disjoint_filter]
      intro I _ h1 h2; exact h1 h2
    rw [hS_union, Finset.card_union_of_disjoint hS_disj]
    congr 1
    · -- `S₀` is in bijection with `k`-subsets of `Fin (4p - 3)` with sum `0`
      refine Finset.card_bij (fun I _ => I.preimage some (Option.some_injective _).injOn) ?_ ?_ ?_
      · intro I hI
        simp only [S₀, S, mem_filter, mem_powersetCard, subset_univ, true_and] at hI ⊢
        obtain ⟨⟨hIcard, hIsum⟩, hnone⟩ := hI
        have hmap : (I.preimage some (Option.some_injective _).injOn).map
            ⟨some, Option.some_injective _⟩ = I := by
          ext o
          simp only [mem_map, Function.Embedding.coeFn_mk, mem_preimage]
          cases o with
          | none => simp [hnone]
          | some i => simp
        refine ⟨?_, ?_⟩
        · have hc := congr_arg Finset.card hmap
          rw [Finset.card_map] at hc
          exact hc.trans hIcard
        · have hs := congr_arg (fun T => ∑ o ∈ T, f' o) hmap
          rw [Finset.sum_map] at hs
          simpa [f'] using hs.trans hIsum
      · intro I₁ hI₁ I₂ hI₂ hEq
        have hn1 : none ∉ I₁ := (mem_filter.mp hI₁).2
        have hn2 : none ∉ I₂ := (mem_filter.mp hI₂).2
        ext o
        cases o with
        | none => simp [hn1, hn2]
        | some i =>
          have h := Finset.ext_iff.mp hEq i
          simpa [mem_preimage] using h
      · intro J hJ
        simp only [mem_filter, mem_powersetCard, subset_univ, true_and] at hJ
        refine ⟨J.map ⟨some, Option.some_injective _⟩, ?_, ?_⟩
        · simp only [S₀, S, mem_filter, mem_powersetCard, subset_univ, true_and, mem_map,
            Function.Embedding.coeFn_mk]
          refine ⟨⟨by simp [hJ.1], ?_⟩, by simp⟩
          rw [Finset.sum_map]
          simpa [f'] using hJ.2
        · ext i
          simp [mem_preimage]
    · -- `S₁` is in bijection with `(k - 1)`-subsets of `Fin (4p - 3)` with sum `0`
      refine Finset.card_bij (fun I _ => I.preimage some (Option.some_injective _).injOn) ?_ ?_ ?_
      · intro I hI
        simp only [S₁, S, mem_filter, mem_powersetCard, subset_univ, true_and] at hI ⊢
        obtain ⟨⟨hIcard, hIsum⟩, hnone⟩ := hI
        have hmap : insert none ((I.preimage some (Option.some_injective _).injOn).map
            ⟨some, Option.some_injective _⟩) = I := by
          ext o
          simp only [mem_insert, mem_map, Function.Embedding.coeFn_mk, mem_preimage]
          cases o with
          | none => simp [hnone]
          | some i => simp
        have hnotmem : none ∉ (I.preimage some (Option.some_injective _).injOn).map
            ⟨some, Option.some_injective _⟩ := by simp
        refine ⟨?_, ?_⟩
        · have hc := congr_arg Finset.card hmap
          rw [Finset.card_insert_of_notMem hnotmem, Finset.card_map] at hc
          omega
        · have hs := congr_arg (fun T => ∑ o ∈ T, f' o) hmap
          rw [Finset.sum_insert hnotmem, Finset.sum_map] at hs
          simpa [f'] using hs.trans hIsum
      · intro I₁ hI₁ I₂ hI₂ hEq
        have hn1 : none ∈ I₁ := (mem_filter.mp hI₁).2
        have hn2 : none ∈ I₂ := (mem_filter.mp hI₂).2
        ext o
        cases o with
        | none => simp [hn1, hn2]
        | some i =>
          have h := Finset.ext_iff.mp hEq i
          simpa [mem_preimage] using h
      · intro J hJ
        simp only [mem_filter, mem_powersetCard, subset_univ, true_and] at hJ
        have hnotmem : none ∉ J.map ⟨some, Option.some_injective _⟩ := by simp
        refine ⟨insert none (J.map ⟨some, Option.some_injective _⟩), ?_, ?_⟩
        · simp only [S₁, S, mem_filter, mem_powersetCard, subset_univ, true_and, mem_insert,
            true_or, and_true]
          refine ⟨by rw [Finset.card_insert_of_notMem hnotmem, Finset.card_map, hJ.1]; omega, ?_⟩
          rw [Finset.sum_insert hnotmem, Finset.sum_map]
          simpa [f'] using hJ.2
        · ext i
          simp [mem_preimage]
  have hf'p : countZS f' p = A₁.card := by
    rw [hsplit p (by omega), hp_zero Finset.univ, zero_add]
    rfl
  have hf'3p : countZS f' (3 * p) = A₃.card := by
    rw [hsplit (3 * p) (by omega), h3p_zero Finset.univ, zero_add]
    rfl
  -- Step 5: Contradiction `2 = 0` in `ZMod p` for odd prime `p`.
  rw [hf'p, hf'3p, hdouble_mod, sub_self] at hdiff
  have h2zero : ((2 : ℕ) : ZMod p) = 0 := by simpa using hdiff.symm
  have hdvd : p ∣ 2 := (ZMod.natCast_eq_zero_iff 2 p).mp h2zero
  have hle : p ≤ 2 := Nat.le_of_dvd (by norm_num) hdvd
  omega

/-- Base case `n = 1`. -/
lemma problem8_one (f : Fin (4 * 1 - 3) → ZMod 1 × ZMod 1) :
    ∃ s : Finset (Fin (4 * 1 - 3)), s.card = 1 ∧ ∑ i ∈ s, f i = 0 := by
  refine ⟨Finset.univ, by simp, ?_⟩
  exact Subsingleton.elim _ 0

/-- Prime `p = 2` via pigeonhole principle. -/
lemma problem8_two (f : Fin (4 * 2 - 3) → ZMod 2 × ZMod 2) :
    ∃ s : Finset (Fin (4 * 2 - 3)), s.card = 2 ∧ ∑ i ∈ s, f i = 0 := by
  have hlt : Fintype.card (ZMod 2 × ZMod 2) < Fintype.card (Fin (4 * 2 - 3)) := by decide
  obtain ⟨i, j, hij, hfeq⟩ := Fintype.exists_ne_map_eq_of_card_lt f hlt
  refine ⟨{i, j}, Finset.card_pair hij, ?_⟩
  rw [Finset.sum_pair hij, hfeq]
  ext <;> simp only [Prod.fst_add, Prod.snd_add, Prod.fst_zero, Prod.snd_zero] <;>
    exact CharTwo.add_self_eq_zero _

/-- Multiplicative reduction: if Kemnitz holds for `a ≥ 1` and `b ≥ 1`, it holds for `a * b`. -/
lemma problem8_mul {a b : ℕ} (ha : 1 ≤ a) (hb : 1 ≤ b)
    (hA : ∀ g : Fin (4 * a - 3) → ZMod a × ZMod a,
      ∃ s : Finset (Fin (4 * a - 3)), s.card = a ∧ ∑ i ∈ s, g i = 0)
    (hB : ∀ g : Fin (4 * b - 3) → ZMod b × ZMod b,
      ∃ s : Finset (Fin (4 * b - 3)), s.card = b ∧ ∑ i ∈ s, g i = 0)
    (f : Fin (4 * (a * b) - 3) → ZMod (a * b) × ZMod (a * b)) :
    ∃ s : Finset (Fin (4 * (a * b) - 3)), s.card = a * b ∧ ∑ i ∈ s, f i = 0 := by
  have : NeZero (a * b) := ⟨by nlinarith⟩
  let F : Fin (4 * (a * b) - 3) → ℤ × ℤ := fun i => (((f i).1.val : ℤ), ((f i).2.val : ℤ))
  have hF_cast : ∀ i, (((F i).1 : ZMod (a * b)), ((F i).2 : ZMod (a * b))) = f i := by
    intro i
    ext <;> simp [F]
  -- Greedily extract `k` pairwise disjoint `a`-element blocks whose integer sums are divisible by `a`.
  have hextract : ∀ k : ℕ, k ≤ 4 * b - 3 →
      ∃ S : Fin k → Finset (Fin (4 * (a * b) - 3)),
        Pairwise (fun j₁ j₂ => Disjoint (S j₁) (S j₂)) ∧
        (∀ j, (S j).card = a) ∧
        (∀ j, ((a : ℤ) ∣ ∑ i ∈ S j, (F i).1) ∧ ((a : ℤ) ∣ ∑ i ∈ S j, (F i).2)) := by
    intro k
    induction k with
    | zero =>
      intro _
      exact ⟨Fin.elim0, fun j => j.elim0, fun j => j.elim0, fun j => j.elim0⟩
    | succ k ih =>
      intro hk
      obtain ⟨S, hdisj, hcard, hdvd⟩ := ih (by omega)
      set used : Finset (Fin (4 * (a * b) - 3)) := Finset.univ.biUnion S
      have hused_card : used.card = k * a := by
        rw [Finset.card_biUnion (fun j₁ _ j₂ _ hne => hdisj hne)]
        simp [hcard]
      set rem : Finset (Fin (4 * (a * b) - 3)) := Finset.univ \ used
      have hrem_card : 4 * a - 3 ≤ rem.card := by
        rw [Finset.card_sdiff, Finset.inter_eq_left.mpr (subset_univ used), Finset.card_univ, Fintype.card_fin, hused_card]
        have hk4 : k ≤ 4 * b - 4 := by omega
        have h1 : k * a ≤ (4 * b - 4) * a := Nat.mul_le_mul_right a hk4
        have h2 : (4 * b - 4) * a + (4 * a - 3) = 4 * (a * b) - 3 := by
          have hab4 : 4 ≤ 4 * b := by omega
          zify [hab4, show 3 ≤ 4 * a by omega, show 3 ≤ 4 * (a * b) by nlinarith]
          ring
        omega
      obtain ⟨T, hTrem, hTcard⟩ := Finset.exists_subset_card_eq hrem_card
      let e : Fin (4 * a - 3) ≃ ↥T := (Fintype.equivFinOfCardEq (by rw [Fintype.card_coe, hTcard])).symm
      let g : Fin (4 * a - 3) → ZMod a × ZMod a :=
        fun t => (((F (e t).1).1 : ZMod a), ((F (e t).1).2 : ZMod a))
      obtain ⟨u, hucard, husum⟩ := hA g
      let emb : Fin (4 * a - 3) ↪ Fin (4 * (a * b) - 3) :=
        e.toEmbedding.trans (Function.Embedding.subtype _)
      let Snew : Finset (Fin (4 * (a * b) - 3)) := u.map emb
      have hSnew_sub : Snew ⊆ rem := by
        intro x hx
        obtain ⟨t, _, rfl⟩ := mem_map.mp hx
        exact hTrem (e t).2
      have hSnew_disj : ∀ j : Fin k, Disjoint (S j) Snew := by
        intro j
        rw [Finset.disjoint_left]
        intro x hxS hxNew
        have hxUsed : x ∈ used := mem_biUnion.mpr ⟨j, mem_univ j, hxS⟩
        exact (mem_sdiff.mp (hSnew_sub hxNew)).2 hxUsed
      have hSnew_card : Snew.card = a := by
        rw [Finset.card_map, hucard]
      have hSnew_dvd : ((a : ℤ) ∣ ∑ i ∈ Snew, (F i).1) ∧ ((a : ℤ) ∣ ∑ i ∈ Snew, (F i).2) := by
        have h1 : ((∑ i ∈ Snew, (F i).1 : ℤ) : ZMod a) = 0 := by
          rw [Finset.sum_map, Int.cast_sum]
          have := congr_arg Prod.fst husum
          simpa [g, emb, Prod.fst_sum] using this
        have h2 : ((∑ i ∈ Snew, (F i).2 : ℤ) : ZMod a) = 0 := by
          rw [Finset.sum_map, Int.cast_sum]
          have := congr_arg Prod.snd husum
          simpa [g, emb, Prod.snd_sum] using this
        exact ⟨(ZMod.intCast_zmod_eq_zero_iff_dvd _ a).mp h1,
               (ZMod.intCast_zmod_eq_zero_iff_dvd _ a).mp h2⟩
      refine ⟨Fin.snoc S Snew, ?_, ?_, ?_⟩
      · intro j₁ j₂ hne
        revert hne
        refine Fin.lastCases ?_ (fun j₁' => ?_) j₁ <;> refine Fin.lastCases ?_ (fun j₂' => ?_) j₂
        · intro hne; exact absurd rfl hne
        · intro _; simpa [Fin.snoc_last, Fin.snoc_castSucc] using (hSnew_disj j₂').symm
        · intro _; simpa [Fin.snoc_last, Fin.snoc_castSucc] using hSnew_disj j₁'
        · intro hne
          simp only [Fin.snoc_castSucc]
          exact hdisj (fun h => hne (by rw [h]))
      · intro j
        refine Fin.lastCases ?_ (fun j' => ?_) j
        · simpa [Fin.snoc_last] using hSnew_card
        · simpa [Fin.snoc_castSucc] using hcard j'
      · intro j
        refine Fin.lastCases ?_ (fun j' => ?_) j
        · simpa [Fin.snoc_last] using hSnew_dvd
        · simpa [Fin.snoc_castSucc] using hdvd j'
  obtain ⟨S, hdisj, hcard, hdvd⟩ := hextract (4 * b - 3) le_rfl
  choose q₁ hq₁ using fun j => (hdvd j).1
  choose q₂ hq₂ using fun j => (hdvd j).2
  let gB : Fin (4 * b - 3) → ZMod b × ZMod b := fun j => ((q₁ j : ZMod b), (q₂ j : ZMod b))
  obtain ⟨U, hUcard, hUsum⟩ := hB gB
  refine ⟨U.biUnion S, ?_, ?_⟩
  · rw [Finset.card_biUnion (fun j₁ _ j₂ _ hne => hdisj hne)]
    simp [hcard, hUcard, mul_comm]
  · have hq₁_dvd : (b : ℤ) ∣ ∑ j ∈ U, q₁ j := by
      rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum]
      have := congr_arg Prod.fst hUsum
      simpa [gB, Prod.fst_sum] using this
    have hq₂_dvd : (b : ℤ) ∣ ∑ j ∈ U, q₂ j := by
      rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum]
      have := congr_arg Prod.snd hUsum
      simpa [gB, Prod.snd_sum] using this
    have hsum1_dvd : ((a * b : ℕ) : ℤ) ∣ ∑ i ∈ U.biUnion S, (F i).1 := by
      rw [Finset.sum_biUnion (fun j₁ _ j₂ _ hne => hdisj hne)]
      simp_rw [hq₁, ← Finset.mul_sum]
      rw [Nat.cast_mul]
      exact mul_dvd_mul_left (a : ℤ) hq₁_dvd
    have hsum2_dvd : ((a * b : ℕ) : ℤ) ∣ ∑ i ∈ U.biUnion S, (F i).2 := by
      rw [Finset.sum_biUnion (fun j₁ _ j₂ _ hne => hdisj hne)]
      simp_rw [hq₂, ← Finset.mul_sum]
      rw [Nat.cast_mul]
      exact mul_dvd_mul_left (a : ℤ) hq₂_dvd
    have h1 : ((∑ i ∈ U.biUnion S, (F i).1 : ℤ) : ZMod (a * b)) = 0 :=
      (ZMod.intCast_zmod_eq_zero_iff_dvd _ (a * b)).mpr hsum1_dvd
    have h2 : ((∑ i ∈ U.biUnion S, (F i).2 : ℤ) : ZMod (a * b)) = 0 :=
      (ZMod.intCast_zmod_eq_zero_iff_dvd _ (a * b)).mpr hsum2_dvd
    ext
    · rw [Prod.fst_sum, Prod.fst_zero, ← h1, Int.cast_sum]
      apply Finset.sum_congr rfl
      intro i _
      exact (congr_arg Prod.fst (hF_cast i)).symm
    · rw [Prod.snd_sum, Prod.snd_zero, ← h2, Int.cast_sum]
      apply Finset.sum_congr rfl
      intro i _
      exact (congr_arg Prod.snd (hF_cast i)).symm

end Problem8Aux

theorem problem8 (n : ℕ) (hn : 1 ≤ n)
    (f : Fin (4 * n - 3) → ZMod n × ZMod n) :
    ∃ s : Finset (Fin (4 * n - 3)),
      s.card = n ∧ ∑ i ∈ s, f i = 0 := by
  induction n using Nat.strong_induction_on with
  | h n ih =>
    by_cases h1 : n = 1
    · subst h1
      exact Problem8Aux.problem8_one f
    · obtain ⟨p, hp_prime, hpn⟩ := Nat.exists_prime_and_dvd h1
      obtain ⟨m, hnm⟩ := hpn
      have hm_pos : 1 ≤ m := by
        rcases Nat.eq_zero_or_pos m with rfl | hpos
        · rw [mul_zero] at hnm; omega
        · exact hpos
      have hP : ∀ g : Fin (4 * p - 3) → ZMod p × ZMod p,
          ∃ s : Finset (Fin (4 * p - 3)), s.card = p ∧ ∑ i ∈ s, g i = 0 := by
        intro g
        rcases eq_or_lt_of_le hp_prime.two_le with rfl | hp2
        · exact Problem8Aux.problem8_two g
        · have : Fact p.Prime := ⟨hp_prime⟩
          exact Problem8Aux.problem8_odd_prime p hp2 g
      by_cases hm1 : m = 1
      · have hnp : n = p := by rw [hnm, hm1, mul_one]
        subst hnp
        exact hP f
      · subst hnm
        have hm_lt : m < p * m := lt_mul_of_one_lt_left hm_pos hp_prime.one_lt
        exact Problem8Aux.problem8_mul hp_prime.one_le hm_pos hP (fun g => ih m hm_lt hm_pos g) f
