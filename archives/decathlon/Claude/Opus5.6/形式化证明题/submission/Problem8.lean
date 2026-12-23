import Mathlib.Tactic
import Mathlib.FieldTheory.ChevalleyWarning
import Mathlib.Combinatorics.Additive.ErdosGinzburgZiv
import Mathlib.Combinatorics.Nullstellensatz
import Mathlib.Combinatorics.Enumerative.DoubleCounting
import Mathlib.Data.Nat.Choose.Lucas
import Mathlib.Data.Nat.Choose.Dvd
import Mathlib.Algebra.BigOperators.Ring.Finset
import Mathlib.Data.Finset.Powerset
import Mathlib.Data.ZMod.Basic
import Mathlib.FieldTheory.Finite.Basic
import Mathlib.Order.Interval.Finset.Nat

namespace P8
open Finset

lemma two_add : ∀ v : ZMod 2 × ZMod 2, v + v = 0 := by decide

section prime
variable {p : ℕ} [Fact p.Prime]

lemma supp_card {σ : Type} [Fintype σ] [DecidableEq σ] (S : Finset σ) :
    ((univ.filter (fun x : σ → ZMod p => univ.filter (fun i => x i ≠ 0) = S)).card : ZMod p) =
      (-1) ^ S.card := by
  have h : univ.filter (fun x : σ → ZMod p => univ.filter (fun i => x i ≠ 0) = S) =
      Fintype.piFinset (fun i => if i ∈ S then univ.erase (0 : ZMod p) else {0}) := by
    ext x
    simp only [mem_filter, mem_univ, true_and, Fintype.mem_piFinset, Finset.ext_iff]
    refine forall_congr' fun i => ?_
    by_cases hi : i ∈ S <;> simp [hi]
  rw [h, Fintype.card_piFinset]
  have h2 : ∀ i, (((if i ∈ S then univ.erase (0 : ZMod p) else {0}) : Finset (ZMod p)).card : ZMod p) =
      if i ∈ S then -1 else 1 := by
    intro i
    split_ifs
    · rw [card_erase_of_mem (mem_univ _), card_univ, ZMod.card,
        Nat.cast_sub (Fact.out : p.Prime).one_lt.le]; simp
    · simp
  rw [Nat.cast_prod, prod_congr rfl fun i _ => h2 i, prod_ite, prod_const, prod_const_one, mul_one]
  simp

lemma cw_type {σ : Type} [Fintype σ] [DecidableEq σ] (g : Fin 3 → σ → ZMod p)
    (h : 3 * (p - 1) < Fintype.card σ) :
    ∑ S : Finset σ, (if ∀ j, ∑ i ∈ S, g j i = 0 then (-1 : ZMod p) ^ S.card else 0) = 0 := by
  classical
  have hp := (Fact.out : p.Prime)
  have hp0 : p - 1 ≠ 0 := by have := hp.two_le; omega
  let F : Fin 3 → MvPolynomial σ (ZMod p) :=
    fun j => ∑ i, MvPolynomial.C (g j i) * MvPolynomial.X i ^ (p - 1)
  have hdeg : ∀ j, (F j).totalDegree ≤ p - 1 := by
    intro j
    refine MvPolynomial.totalDegree_finsetSum_le fun i _ => ?_
    refine (MvPolynomial.totalDegree_mul _ _).trans ?_
    rw [MvPolynomial.totalDegree_C, zero_add]
    exact (MvPolynomial.totalDegree_X_pow _ _).le
  have hsum : ∑ j, (F j).totalDegree < Fintype.card σ := by
    refine lt_of_le_of_lt (sum_le_sum fun j _ => hdeg j) ?_
    simpa using h
  have hcw := char_dvd_card_solutions_of_fintype_sum_lt p hsum
  rw [← ZMod.natCast_eq_zero_iff, Fintype.card_subtype] at hcw
  have hev : ∀ (x : σ → ZMod p) j, MvPolynomial.eval x (F j) =
      ∑ i ∈ univ.filter (fun i => x i ≠ 0), g j i := by
    intro x j
    simp only [F, map_sum, map_mul, MvPolynomial.eval_C, map_pow, MvPolynomial.eval_X]
    rw [sum_filter]
    refine sum_congr rfl fun i _ => ?_
    by_cases hx : x i = 0
    · simp [hx, hp0]
    · simp [hx, ZMod.pow_card_sub_one_eq_one hx]
  simp only [hev] at hcw
  rw [card_filter, Nat.cast_sum, ← sum_fiberwise (s := univ)
    (g := fun x : σ → ZMod p => univ.filter (fun i => x i ≠ 0))] at hcw
  refine Eq.trans (sum_congr rfl fun S _ => ?_) hcw
  have h3 : ∑ x ∈ univ.filter (fun x : σ → ZMod p => univ.filter (fun i => x i ≠ 0) = S),
      ((if ∀ j, ∑ i ∈ univ.filter (fun i => x i ≠ 0), g j i = 0 then 1 else 0 : ℕ) : ZMod p) =
      ∑ x ∈ univ.filter (fun x : σ → ZMod p => univ.filter (fun i => x i ≠ 0) = S),
      ((if ∀ j, ∑ i ∈ S, g j i = 0 then 1 else 0 : ℕ) : ZMod p) :=
    sum_congr rfl fun x hx => by rw [(mem_filter.1 hx).2]
  rw [h3, sum_const, nsmul_eq_mul, supp_card]
  split_ifs <;> simp

lemma cw (X : Finset ℕ) (g : Fin 3 → ℕ → ZMod p) (h : 3 * (p - 1) < X.card) :
    ∑ S ∈ X.powerset, (if ∀ j, ∑ i ∈ S, g j i = 0 then (-1 : ZMod p) ^ S.card else 0) = 0 := by
  classical
  refine Eq.trans (Eq.symm ?_) (cw_type (σ := {i // i ∈ X}) (fun j i => g j i) (by simpa using h))
  refine sum_nbij' (fun S => S.map (Function.Embedding.subtype _)) (fun T => T.subtype (· ∈ X)) ?_ ?_ ?_ ?_ ?_
  · intro S _
    rw [mem_powerset]
    intro x hx
    obtain ⟨y, _, rfl⟩ := mem_map.1 hx
    exact y.2
  · intro T _; exact mem_univ _
  · intro S _; ext x; simp
  · intro T hT
    rw [subtype_map]
    exact filter_true_of_mem fun x hx => mem_powerset.1 hT hx
  · intro S _
    simp only [sum_map, card_map, Function.Embedding.coe_subtype]

/-- zero-sum subsets of size `k` -/
def G (f : ℕ → ZMod p × ZMod p) (k : ℕ) (X : Finset ℕ) : Finset (Finset ℕ) :=
  (powersetCard k X).filter (fun S => ∑ i ∈ S, f i = 0)

lemma mem_G {f : ℕ → ZMod p × ZMod p} {k : ℕ} {X S : Finset ℕ} :
    S ∈ G f k X ↔ S ⊆ X ∧ S.card = k ∧ ∑ i ∈ S, f i = 0 := by
  rw [G, mem_filter, mem_powersetCard, and_assoc]

lemma G_mono (f : ℕ → ZMod p × ZMod p) (k : ℕ) {X Y : Finset ℕ} (h : Y ⊆ X) : G f k Y ⊆ G f k X := by
  intro S hS; rw [mem_G] at hS ⊢; exact ⟨hS.1.trans h, hS.2⟩

lemma G_big (f : ℕ → ZMod p × ZMod p) (k : ℕ) {X : Finset ℕ} (h : X.card < k) : (G f k X).card = 0 := by
  rw [card_eq_zero, eq_empty_iff_forall_notMem]
  intro S hS; rw [mem_G] at hS
  have := card_le_card hS.1; omega

lemma G_zero (f : ℕ → ZMod p × ZMod p) (X : Finset ℕ) : (G f 0 X).card = 1 := by
  rw [card_eq_one]
  refine ⟨∅, ?_⟩
  ext S; rw [mem_G, mem_singleton, card_eq_zero]
  constructor
  · exact fun h => h.2.1
  · rintro rfl; simp

lemma sum_by_card (f : ℕ → ZMod p × ZMod p) (X : Finset ℕ) (c : ℕ → Prop) [DecidablePred c] (e : ℕ → ZMod p) :
    ∑ S ∈ X.powerset, (if c S.card ∧ ∑ i ∈ S, f i = 0 then e S.card else 0) =
      ∑ k ∈ range (X.card + 1), (if c k then e k * (G f k X).card else 0) := by
  rw [sum_powerset]
  refine sum_congr rfl fun k _ => ?_
  rw [G, card_filter, Nat.cast_sum]
  split_ifs with hc
  · rw [mul_sum]
    refine sum_congr rfl fun S hS => ?_
    have := (mem_powersetCard.1 hS).2
    rw [this]
    by_cases h : ∑ i ∈ S, f i = 0 <;> simp [h, hc]
  · refine sum_eq_zero fun S hS => ?_
    have := (mem_powersetCard.1 hS).2
    rw [this, if_neg (fun h => hc h.1)]

lemma rawA (f : ℕ → ZMod p × ZMod p) (X : Finset ℕ) (h : 3 * (p - 1) < X.card) :
    ∑ S ∈ X.powerset, (if (S.card : ZMod p) = 0 ∧ ∑ i ∈ S, f i = 0 then (-1 : ZMod p) ^ S.card else 0) = 0 := by
  refine Eq.trans (sum_congr rfl fun S _ => ?_) (cw X ![fun _ => 1, fun i => (f i).1, fun i => (f i).2] h)
  refine if_congr ?_ rfl rfl
  simp only [Fin.forall_fin_succ, Matrix.cons_val_zero, Matrix.cons_val_succ, sum_const, nsmul_eq_mul,
    mul_one, IsEmpty.forall_iff, and_true, Prod.ext_iff, Prod.fst_sum, Prod.snd_sum, Prod.fst_zero,
    Prod.snd_zero]

lemma pick (φ : ℕ → ZMod p) (n : ℕ) (hn : n ≤ 4 * p) (h : ∀ k, n ≤ k → φ k = 0) :
    ∑ k ∈ range n, (if (k : ZMod p) = 0 then φ k else 0) = φ 0 + φ p + φ (2 * p) + φ (3 * p) := by
  have hp := (Fact.out : p.Prime).pos
  have h1 : ∑ k ∈ range n, (if (k : ZMod p) = 0 then φ k else 0) =
      ∑ k ∈ range (4 * p), (if (k : ZMod p) = 0 then φ k else 0) := by
    apply sum_subset (range_subset_range.2 hn)
    intro k _ hk
    rw [h k (by simpa using hk)]; simp
  rw [h1, ← sum_filter]
  have h2 : (range (4 * p)).filter (fun k : ℕ => (k : ZMod p) = 0) = {0, p, 2 * p, 3 * p} := by
    ext k
    simp only [mem_filter, mem_range, mem_insert, mem_singleton, ZMod.natCast_eq_zero_iff]
    constructor
    · rintro ⟨h3, c, rfl⟩
      have : c < 4 := by
        by_contra hc
        have : p * 4 ≤ p * c := Nat.mul_le_mul_left _ (by omega)
        omega
      interval_cases c <;> simp [mul_comm]
    · rintro (rfl | rfl | rfl | rfl)
      · exact ⟨by omega, dvd_zero _⟩
      · exact ⟨by omega, dvd_rfl⟩
      · exact ⟨by omega, Dvd.intro_left _ rfl⟩
      · exact ⟨by omega, Dvd.intro_left _ rfl⟩
  rw [h2, sum_insert, sum_insert, sum_insert, sum_singleton]
  · ring
  · simp; omega
  · simp; omega
  · simp; omega

lemma A (hodd : Odd p) (f : ℕ → ZMod p × ZMod p) (X : Finset ℕ) (h : 3 * p - 2 ≤ X.card) (h' : X.card < 4 * p) :
    (1 : ZMod p) - (G f p X).card + (G f (2 * p) X).card - (G f (3 * p) X).card = 0 := by
  have hp := (Fact.out : p.Prime).pos
  have h1 := rawA f X (by omega)
  rw [sum_by_card f X (fun k => (k : ZMod p) = 0) (fun k => (-1) ^ k),
    pick (fun k => (-1 : ZMod p) ^ k * ((G f k X).card : ZMod p)) _ (by omega)
      (fun k hk => by rw [G_big f k (by omega)]; simp)] at h1
  simp only [G_zero, hodd.neg_one_pow, pow_mul, pow_zero] at h1
  have e2 : ((-1 : ZMod p) ^ 2) ^ p = 1 := by simp
  have e3 : ((-1 : ZMod p) ^ 3) ^ p = -1 := by
    rw [show (-1 : ZMod p) ^ 3 = -1 by ring, hodd.neg_one_pow]
  rw [e2, e3] at h1
  push_cast at h1
  linear_combination h1

lemma B (hodd : Odd p) (f : ℕ → ZMod p × ZMod p) (X : Finset ℕ) (h : 3 * p - 3 ≤ X.card) (h' : X.card < 4 * p - 1) :
    (1 : ZMod p) - (G f p X).card + (G f (2 * p) X).card - (G f (3 * p) X).card
      - (G f (p - 1) X).card + (G f (2 * p - 1) X).card - (G f (3 * p - 1) X).card = 0 := by
  have hp := (Fact.out : p.Prime).pos
  obtain ⟨a, ha⟩ := Infinite.exists_notMem_finset X
  have h1 := rawA (Function.update f a 0) (insert a X) (by rw [card_insert_of_notMem ha]; omega)
  rw [sum_powerset_insert ha] at h1
  have hnot : ∀ S ∈ X.powerset, a ∉ S := fun S hS h => ha (mem_powerset.1 hS h)
  have hfS : ∀ S ∈ X.powerset, ∑ i ∈ S, Function.update f a 0 i = ∑ i ∈ S, f i := by
    intro S hS
    refine sum_congr rfl fun i hi => Function.update_of_ne ?_ _ _
    rintro rfl; exact hnot S hS hi
  have e1 : ∀ S ∈ X.powerset,
      (if ((S.card : ℕ) : ZMod p) = 0 ∧ ∑ i ∈ S, Function.update f a 0 i = 0 then (-1 : ZMod p) ^ S.card else 0) =
      (if ((S.card : ℕ) : ZMod p) = 0 ∧ ∑ i ∈ S, f i = 0 then (-1 : ZMod p) ^ S.card else 0) := by
    intro S hS; rw [hfS S hS]
  have e2 : ∀ S ∈ X.powerset,
      (if (((insert a S).card : ℕ) : ZMod p) = 0 ∧ ∑ i ∈ insert a S, Function.update f a 0 i = 0
        then (-1 : ZMod p) ^ (insert a S).card else 0) =
      (if ((S.card + 1 : ℕ) : ZMod p) = 0 ∧ ∑ i ∈ S, f i = 0 then (-1 : ZMod p) ^ (S.card + 1) else 0) := by
    intro S hS
    rw [card_insert_of_notMem (hnot S hS), sum_insert (hnot S hS), hfS S hS, Function.update_self, zero_add]
  rw [sum_congr rfl e1, sum_congr rfl e2, sum_by_card f X (fun k => (k : ZMod p) = 0) (fun k => (-1) ^ k),
    sum_by_card f X (fun k => ((k + 1 : ℕ) : ZMod p) = 0) (fun k => (-1) ^ (k + 1)),
    pick (fun k => (-1 : ZMod p) ^ k * ((G f k X).card : ZMod p)) _ (by omega)
      (fun k hk => by rw [G_big f k (by omega)]; simp)] at h1
  have h3 := pick (fun k => if k = 0 then 0 else (-1 : ZMod p) ^ k * ((G f (k - 1) X).card : ZMod p)) (X.card + 2)
    (by omega) (fun k hk => by rw [if_neg (by omega), G_big f (k - 1) (by omega)]; simp)
  rw [sum_range_succ'] at h3
  simp only [Nat.add_sub_cancel, Nat.succ_ne_zero, if_false, if_true, ite_self, add_zero] at h3
  rw [h3] at h1
  rw [if_neg (by omega : p ≠ 0), if_neg (by omega : 2 * p ≠ 0), if_neg (by omega : 3 * p ≠ 0)] at h1
  simp only [G_zero, hodd.neg_one_pow, pow_mul, pow_zero] at h1
  have e2 : ((-1 : ZMod p) ^ 2) ^ p = 1 := by simp
  have e3 : ((-1 : ZMod p) ^ 3) ^ p = -1 := by
    rw [show (-1 : ZMod p) ^ 3 = -1 by ring, hodd.neg_one_pow]
  rw [e2, e3] at h1
  push_cast at h1
  linear_combination h1

lemma double (f : ℕ → ZMod p × ZMod p) (X : Finset ℕ) (k q : ℕ) :
    ∑ J ∈ powersetCard q X, (G f k (X \ J)).card = (X.card - k).choose q * (G f k X).card := by
  have h1 : ∀ J ∈ powersetCard q X, (G f k (X \ J)).card =
      ∑ S ∈ G f k X, if Disjoint S J then 1 else 0 := by
    intro J _
    rw [← card_filter]
    congr 1
    ext S
    rw [mem_filter, mem_G, mem_G, subset_sdiff]
    tauto
  rw [sum_congr rfl h1, sum_comm]
  have h2 : ∀ S ∈ G f k X, ∑ J ∈ powersetCard q X, (if Disjoint S J then 1 else 0) =
      (X.card - k).choose q := by
    intro S hS
    rw [mem_G] at hS
    rw [← card_filter, ← hS.2.1, ← card_sdiff_of_subset hS.1, ← card_powersetCard]
    congr 1
    ext J
    rw [mem_filter, mem_powersetCard, mem_powersetCard, subset_sdiff, disjoint_comm]
    tauto
  rw [sum_congr rfl h2, sum_const, smul_eq_mul, mul_comm]

lemma lucas (a b : ℕ) (hb : b < p) : ((a * p + b).choose p : ZMod p) = a := by
  have hp := (Fact.out : p.Prime)
  have h := Choose.choose_modEq_choose_mod_mul_choose_div_nat (p := p) (n := a * p + b) (k := p)
  rw [← ZMod.natCast_eq_natCast_iff] at h
  rw [h, Nat.mod_self, Nat.div_self hp.pos, Nat.choose_zero_right, one_mul, Nat.choose_one_right,
    mul_comm a p, Nat.mul_add_div hp.pos, Nat.div_eq_of_lt hb, add_zero]

lemma lemma6 (hodd : Odd p) (hp3 : 3 ≤ p) (f : ℕ → ZMod p × ZMod p) (X : Finset ℕ) (hX : X.card = 4 * p - 3)
    (h0 : G f p X = ∅) : ((G f (p - 1) X).card : ZMod p) = (G f (3 * p - 1) X).card := by
  have hz : ∀ Y ⊆ X, (G f p Y).card = 0 := by
    intro Y hY
    rw [card_eq_zero, ← subset_empty, ← h0]; exact G_mono f p hY
  have hval : ∀ Y ⊆ X, 3 * p - 2 ≤ Y.card → Y.card < 3 * p → ((G f (2 * p) Y).card : ZMod p) = -1 := by
    intro Y hY h1 h2
    have := A hodd f Y h1 (by omega)
    rw [hz Y hY, G_big f (3 * p) h2] at this
    push_cast at this
    linear_combination this
  have key : ∑ S ∈ G f (p - 1) X, (G f (2 * p) (X \ S)).card = ∑ D ∈ G f (3 * p - 1) X, (G f (2 * p) D).card := by
    rw [← card_sigma, ← card_sigma]
    refine card_nbij' (fun x => ⟨x.1 ∪ x.2, x.2⟩) (fun x => ⟨x.1 \ x.2, x.2⟩) ?_ ?_ ?_ ?_
    · rintro ⟨S, T⟩ h
      simp only [coe_sigma, Set.mem_sigma_iff, mem_coe, mem_G, subset_sdiff] at h ⊢
      obtain ⟨⟨a1, a2, a3⟩, ⟨b1, b1'⟩, b2, b3⟩ := h
      refine ⟨⟨union_subset a1 b1, ?_, ?_⟩, subset_union_right, b2, b3⟩
      · rw [card_union_of_disjoint b1'.symm]; omega
      · rw [sum_union b1'.symm, a3, b3, add_zero]
    · rintro ⟨D, T⟩ h
      simp only [coe_sigma, Set.mem_sigma_iff, mem_coe, mem_G, subset_sdiff] at h ⊢
      obtain ⟨⟨a1, a2, a3⟩, b1, b2, b3⟩ := h
      refine ⟨⟨sdiff_subset.trans a1, ?_, ?_⟩, ⟨b1.trans a1, disjoint_sdiff⟩, b2, b3⟩
      · rw [card_sdiff_of_subset b1]; omega
      · have := sum_sdiff b1 (f := f)
        rw [b3, add_zero, a3] at this; exact this
    · rintro ⟨S, T⟩ h
      simp only [coe_sigma, Set.mem_sigma_iff, mem_coe, mem_G, subset_sdiff] at h
      simp only [Sigma.mk.injEq, heq_eq_eq, and_true]
      rw [union_sdiff_right]; exact sdiff_eq_self_of_disjoint h.2.1.2.symm
    · rintro ⟨D, T⟩ h
      simp only [coe_sigma, Set.mem_sigma_iff, mem_coe, mem_G] at h
      simp only [Sigma.mk.injEq, heq_eq_eq, and_true]
      exact sdiff_union_of_subset h.2.1
  have key' := congrArg (fun n : ℕ => (n : ZMod p)) key
  simp only [Nat.cast_sum] at key'
  rw [sum_congr rfl (g := fun _ => (-1 : ZMod p)) (by
      intro S hS
      rw [mem_G] at hS
      have hc := card_sdiff_of_subset hS.1
      exact hval _ sdiff_subset (by omega) (by omega)),
    sum_congr (s₁ := G f (3 * p - 1) X) rfl (g := fun _ => (-1 : ZMod p)) (by
      intro D hD
      rw [mem_G] at hD
      exact hval _ hD.1 (by omega) (by omega)), sum_const, sum_const, nsmul_eq_mul, nsmul_eq_mul] at key'
  linear_combination -key'

theorem odd_prime (hp3 : 3 ≤ p) (f : ℕ → ZMod p × ZMod p) (X : Finset ℕ)
    (hX : X.card = 4 * p - 3) : ∃ S ⊆ X, S.card = p ∧ ∑ i ∈ S, f i = 0 := by
  have hp := (Fact.out : p.Prime)
  have hodd : Odd p := hp.odd_of_ne_two (by omega)
  by_contra hcon
  have h0 : G f p X = ∅ := by
    rw [eq_empty_iff_forall_notMem]
    intro S hS; rw [mem_G] at hS; exact hcon ⟨S, hS⟩
  have hz : ∀ Y ⊆ X, (G f p Y).card = 0 := by
    intro Y hY
    rw [card_eq_zero, ← subset_empty, ← h0]; exact G_mono f p hY
  have h3 : (G f (3 * p) X).card = 0 := by
    rw [card_eq_zero, eq_empty_iff_forall_notMem]
    intro D hD
    rw [mem_G] at hD
    obtain ⟨x, hx⟩ : D.Nonempty := by rw [← card_pos]; omega
    have hc := card_erase_of_mem hx
    have hsub : D.erase x ⊆ X := (erase_subset _ _).trans hD.1
    have h1 := A hodd f (D.erase x) (by omega) (by omega)
    rw [hz _ hsub, G_big f (3 * p) (by omega)] at h1
    have hne : (G f (2 * p) (D.erase x)).Nonempty := by
      rw [nonempty_iff_ne_empty]
      intro h; rw [h] at h1; simp at h1
    obtain ⟨T, hT⟩ := hne
    rw [mem_G] at hT
    have hTD : T ⊆ D := hT.1.trans (erase_subset _ _)
    refine hcon ⟨D \ T, sdiff_subset.trans hD.1, ?_, ?_⟩
    · rw [card_sdiff_of_subset hTD]; omega
    · have := sum_sdiff hTD (f := f)
      rw [hT.2.2, add_zero, hD.2.2] at this; exact this
  have eA := A hodd f X (by omega) (by omega)
  have eB := B hodd f X (by omega) (by omega)
  have e6 := lemma6 hodd hp3 f X hX h0
  rw [hz X subset_rfl, h3] at eA eB
  have hJ : ∀ J ∈ powersetCard p X, (1 : ZMod p) + (G f (2 * p) (X \ J)).card
      - (G f (p - 1) (X \ J)).card + (G f (2 * p - 1) (X \ J)).card = 0 := by
    intro J hJ
    rw [mem_powersetCard] at hJ
    have hc := card_sdiff_of_subset hJ.1
    have := B hodd f (X \ J) (by omega) (by omega)
    rw [hz _ sdiff_subset, G_big f (3 * p) (by omega), G_big f (3 * p - 1) (by omega)] at this
    push_cast at this
    linear_combination this
  have hsum := sum_eq_zero hJ
  rw [sum_add_distrib, sum_sub_distrib, sum_add_distrib, sum_const, card_powersetCard, nsmul_eq_mul,
    mul_one, ← Nat.cast_sum, ← Nat.cast_sum, ← Nat.cast_sum, double, double, double, hX] at hsum
  have c1 : ((4 * p - 3).choose p : ZMod p) = 3 := by
    rw [show 4 * p - 3 = 3 * p + (p - 3) by omega, lucas _ _ (by omega)]; norm_num
  have c2 : ((4 * p - 3 - 2 * p).choose p : ZMod p) = 1 := by
    rw [show 4 * p - 3 - 2 * p = 1 * p + (p - 3) by omega, lucas _ _ (by omega)]; norm_num
  have c3 : ((4 * p - 3 - (p - 1)).choose p : ZMod p) = 2 := by
    rw [show 4 * p - 3 - (p - 1) = 2 * p + (p - 2) by omega, lucas _ _ (by omega)]; norm_num
  have c4 : ((4 * p - 3 - (2 * p - 1)).choose p : ZMod p) = 1 := by
    rw [show 4 * p - 3 - (2 * p - 1) = 1 * p + (p - 2) by omega, lucas _ _ (by omega)]; norm_num
  rw [Nat.cast_mul, Nat.cast_mul, Nat.cast_mul, c1, c2, c3, c4] at hsum
  push_cast at eA eB
  have h2 : (2 : ZMod p) = 0 := by linear_combination hsum - eB + e6
  have h2' : ((2 : ℕ) : ZMod p) = 0 := by exact_mod_cast h2
  rw [ZMod.natCast_eq_zero_iff] at h2'
  have := Nat.le_of_dvd (by norm_num) h2'
  omega

theorem any_prime (f : ℕ → ZMod p × ZMod p) (X : Finset ℕ)
    (hX : 4 * p - 3 ≤ X.card) : ∃ S ⊆ X, S.card = p ∧ ∑ i ∈ S, f i = 0 := by
  have hp := (Fact.out : p.Prime)
  by_cases hp3 : 3 ≤ p
  · obtain ⟨Y, hY, hYc⟩ := exists_subset_card_eq hX
    obtain ⟨S, hS, h⟩ := odd_prime hp3 f Y hYc
    exact ⟨S, hS.trans hY, h⟩
  · have hp2 : p = 2 := by have := hp.two_le; omega
    subst hp2
    obtain ⟨x, hx, y, hy, hne, hxy⟩ := exists_ne_map_eq_of_card_lt_of_maps_to (s := X)
      (t := (univ : Finset (ZMod 2 × ZMod 2))) (f := f) (by simp; omega) (fun _ _ => mem_univ _)
    refine ⟨{x, y}, ?_, card_pair hne, ?_⟩
    · intro z hz; rcases mem_insert.1 hz with rfl | hz
      · exact hx
      · rw [mem_singleton.1 hz]; exact hy
    · rw [sum_pair hne, hxy]
      exact two_add _
end prime

/-- the integral statement -/
def P (n : ℕ) : Prop := ∀ (X : Finset ℕ) (f g : ℕ → ℤ), 4 * n - 3 ≤ X.card →
  ∃ S ⊆ X, S.card = n ∧ (n : ℤ) ∣ ∑ i ∈ S, f i ∧ (n : ℤ) ∣ ∑ i ∈ S, g i

lemma P_prime {p : ℕ} (hp : p.Prime) : P p := by
  intro X f g hX
  haveI : Fact p.Prime := ⟨hp⟩
  obtain ⟨S, hS, hc, hs⟩ := any_prime (fun i => ((f i : ZMod p), (g i : ZMod p))) X hX
  rw [Prod.ext_iff, Prod.fst_sum, Prod.snd_sum] at hs
  refine ⟨S, hS, hc, ?_, ?_⟩
  · rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum]; exact hs.1
  · rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum]; exact hs.2

lemma packing {a : ℕ} (ha : P a) (ha1 : 1 ≤ a) (f g : ℕ → ℤ) (k : ℕ) : ∀ X : Finset ℕ, k * a + (3 * a - 3) ≤ X.card →
    ∃ U : ℕ → Finset ℕ, (∀ i < k, U i ⊆ X ∧ (U i).card = a ∧ (a : ℤ) ∣ ∑ j ∈ U i, f j ∧
      (a : ℤ) ∣ ∑ j ∈ U i, g j) ∧ ∀ i < k, ∀ j < k, i ≠ j → Disjoint (U i) (U j) := by
  induction k with
  | zero => intro X _; exact ⟨fun _ => ∅, by simp, by simp⟩
  | succ k ih =>
    intro X hX
    rw [Nat.succ_mul] at hX
    obtain ⟨S, hS, hc, h1, h2⟩ := ha X f g (by omega)
    have hcs := card_sdiff_of_subset hS
    obtain ⟨U, hU, hd⟩ := ih (X \ S) (by omega)
    refine ⟨fun i => if i = k then S else U i, ?_, ?_⟩
    · intro i hi
      by_cases h : i = k
      · simp only [h, if_true]; exact ⟨hS, hc, h1, h2⟩
      · simp only [h, if_false]
        obtain ⟨u1, u2⟩ := hU i (by omega)
        exact ⟨u1.trans sdiff_subset, u2⟩
    · intro i hi j hj hij
      by_cases h : i = k
      · have hj' : j ≠ k := by omega
        simp only [h, hj', if_true, if_false]
        exact (subset_sdiff.1 (hU j (by omega)).1).2.symm
      · by_cases h' : j = k
        · simp only [h, h', if_true, if_false]
          exact (subset_sdiff.1 (hU i (by omega)).1).2
        · simp only [h, h', if_false]
          exact hd i (by omega) j (by omega) hij

lemma P_mul {a b : ℕ} (ha : P a) (hb : P b) (ha1 : 1 ≤ a) (hb1 : 1 ≤ b) : P (a * b) := by
  intro X f g hX
  have hcount : (4 * b - 3) * a + (3 * a - 3) ≤ X.card := by
    obtain ⟨c, rfl⟩ : ∃ c, b = c + 1 := ⟨b - 1, by omega⟩
    have e1 : (4 * (c + 1) - 3) * a = 4 * (a * c) + a := by
      rw [show 4 * (c + 1) - 3 = 4 * c + 1 by omega]; ring
    have e2 : a * (c + 1) = a * c + a := by ring
    rw [e2] at hX; rw [e1]; omega
  obtain ⟨U, hU, hd⟩ := packing ha ha1 f g _ X hcount
  obtain ⟨T, hT, hTc, h1, h2⟩ := hb (range (4 * b - 3)) (fun i => (∑ j ∈ U i, f j) / a)
    (fun i => (∑ j ∈ U i, g j) / a) (by simp)
  have hTl : ∀ i ∈ T, i < 4 * b - 3 := fun i hi => mem_range.1 (hT hi)
  have hdis : (T : Set ℕ).PairwiseDisjoint U := fun i hi j hj hij => hd i (hTl i hi) j (hTl j hj) hij
  refine ⟨T.biUnion U, ?_, ?_, ?_, ?_⟩
  · exact biUnion_subset.2 fun i hi => (hU i (hTl i hi)).1
  · rw [card_biUnion hdis, sum_congr rfl fun i hi => (hU i (hTl i hi)).2.1, sum_const, hTc, smul_eq_mul,
      mul_comm]
  · rw [sum_biUnion hdis, sum_congr rfl fun i hi => (Int.mul_ediv_cancel' (hU i (hTl i hi)).2.2.1).symm,
      ← mul_sum, Nat.cast_mul]
    exact mul_dvd_mul_left _ h1
  · rw [sum_biUnion hdis, sum_congr rfl fun i hi => (Int.mul_ediv_cancel' (hU i (hTl i hi)).2.2.2).symm,
      ← mul_sum, Nat.cast_mul]
    exact mul_dvd_mul_left _ h2

lemma P_one : P 1 := by
  intro X f g hX
  obtain ⟨x, hx⟩ : X.Nonempty := by rw [← card_pos]; omega
  exact ⟨{x}, by simpa using hx, by simp, by simp, by simp⟩

lemma P_all (n : ℕ) (hn : 1 ≤ n) : P n := by
  induction n using induction_on_primes with
  | zero => omega
  | one => exact P_one
  | prime_mul p a hp ih =>
    have ha : 1 ≤ a := by
      rcases Nat.eq_zero_or_pos a with h | h
      · subst h; simp at hn
      · exact h
    exact P_mul (P_prime hp) (ih ha) hp.one_lt.le ha

end P8

theorem problem8 (n : ℕ) (hn : 1 ≤ n)
    (f : Fin (4 * n - 3) → ZMod n × ZMod n) :
    ∃ s : Finset (Fin (4 * n - 3)),
      s.card = n ∧ ∑ i ∈ s, f i = 0 := by
  classical
  haveI : NeZero n := ⟨by omega⟩
  let e : Fin (4 * n - 3) ↪ ℕ := Fin.valEmbedding
  let F : ℕ → ℤ := fun i => if h : i < 4 * n - 3 then ((f ⟨i, h⟩).1.val : ℤ) else 0
  let H : ℕ → ℤ := fun i => if h : i < 4 * n - 3 then ((f ⟨i, h⟩).2.val : ℤ) else 0
  obtain ⟨S, hS, hc, h1, h2⟩ := P8.P_all n hn (Finset.range (4 * n - 3)) F H (by simp)
  have hmap : (Finset.univ.filter (fun i : Fin (4 * n - 3) => (i : ℕ) ∈ S)).map e = S := by
    ext x
    simp only [Finset.mem_map, Finset.mem_filter, Finset.mem_univ, true_and]
    constructor
    · rintro ⟨i, hi, rfl⟩; exact hi
    · intro hx; exact ⟨⟨x, Finset.mem_range.1 (hS hx)⟩, hx, rfl⟩
  refine ⟨Finset.univ.filter (fun i : Fin (4 * n - 3) => (i : ℕ) ∈ S), ?_, ?_⟩
  · rw [← Finset.card_map e, hmap, hc]
  · rw [← hmap, Finset.sum_map, ← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum] at h1 h2
    rw [Prod.ext_iff, Prod.fst_sum, Prod.snd_sum]
    constructor
    · rw [Prod.fst_zero, ← h1]
      refine Finset.sum_congr rfl fun i _ => ?_
      simp [F, e]
    · rw [Prod.snd_zero, ← h2]
      refine Finset.sum_congr rfl fun i _ => ?_
      simp [H, e]

#print axioms problem8
