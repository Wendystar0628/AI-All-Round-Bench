import Mathlib.FieldTheory.ChevalleyWarning
import Mathlib.Combinatorics.Additive.ErdosGinzburgZiv
import Mathlib.Data.Nat.Choose.Lucas
import Mathlib.Algebra.BigOperators.Group.Finset.Powerset
import Mathlib.Tactic.FinCases
import Mathlib.Tactic.IntervalCases
import Mathlib.Tactic.LinearCombination
import Mathlib.Tactic.TautoSet

open Finset MvPolynomial
open scoped BigOperators

namespace KemnitzCW

variable {ι : Type*} {p : ℕ} [Fact p.Prime]

section Field

variable {α : Type*} [Fintype α]

private noncomputable def supp (x : α → ZMod p) : Finset α :=
  univ.filter fun i => x i ≠ 0

private noncomputable def equation (c : α → ZMod p) : MvPolynomial α (ZMod p) :=
  ∑ i, c i • X i ^ (p - 1)

private lemma equation_degree (c : α → ZMod p) :
    (equation c).totalDegree ≤ p - 1 := by
  apply totalDegree_finsetSum_le
  intro i _
  exact (totalDegree_smul_le ..).trans (totalDegree_X_pow ..).le

private lemma equation_eval (c x : α → ZMod p) :
    eval x (equation c) = ∑ i ∈ supp x, c i := by
  classical
  simp [equation, supp, ZMod.pow_card_sub_one, sum_filter]

-- Count the assignments having precisely the prescribed nonzero coordinates.
private lemma support_fiber [DecidableEq α] (t : Finset α) :
    (univ.filter (fun x : α → ZMod p => supp x = t)).card = (p - 1) ^ t.card := by
  classical
  let options (i : α) : Finset (ZMod p) := if i ∈ t then univ.erase 0 else {0}
  have fiber : univ.filter (fun x : α → ZMod p => supp x = t) = Fintype.piFinset options := by
    ext x
    simp only [mem_filter, mem_univ, true_and, Fintype.mem_piFinset]
    constructor
    · intro h i
      have hi : i ∈ t ↔ x i ≠ 0 := by rw [← h]; simp [supp]
      by_cases hit : i ∈ t <;> simp_all [options]
    · intro h
      ext i
      specialize h i
      by_cases hit : i ∈ t <;> simp_all [options, supp]
  rw [fiber, Fintype.card_piFinset]
  have sizes (i : α) : (options i).card = if i ∈ t then p - 1 else 1 := by
    by_cases hi : i ∈ t <;> simp [options, hi, card_erase_of_mem, ZMod.card]
  simp_rw [sizes]
  simp

private lemma field_count (a b : α → ZMod p) (hs : 3 * (p - 1) < Fintype.card α) :
    ∑ t : Finset α, (if p ∣ t.card ∧ ∑ i ∈ t, a i = 0 ∧ ∑ i ∈ t, b i = 0
      then (-1 : ZMod p) ^ t.card else 0) = 0 := by
  classical
  let c : Fin 3 → α → ZMod p := ![fun _ => 1, a, b]
  let P (j : Fin 3) := equation (c j)
  have degrees : (∑ j, (P j).totalDegree) < Fintype.card α := calc
    _ ≤ ∑ _j : Fin 3, (p - 1) := sum_le_sum fun j _ => equation_degree (c j)
    _ = 3 * (p - 1) := by simp
    _ < _ := hs
  -- Chevalley–Warning counts simultaneous roots of the three equations.
  have cw := char_dvd_card_solutions_of_fintype_sum_lt (f := P) p degrees
  let goodSupport (t : Finset α) := p ∣ t.card ∧ ∑ i ∈ t, a i = 0 ∧ ∑ i ∈ t, b i = 0
  have roots (x : α → ZMod p) : (∀ j, eval x (P j) = 0) ↔ goodSupport (supp x) := by
    simp [Fin.forall_fin_succ, P, c, equation_eval, goodSupport, CharP.cast_eq_zero_iff (ZMod p) p]
  let solutions := univ.filter fun x : α → ZMod p => ∀ j, eval x (P j) = 0
  have hcard : Fintype.card {x : α → ZMod p // ∀ j, eval x (P j) = 0} = solutions.card :=
    Fintype.card_of_subtype _ fun x => by simp [solutions]
  have cwFin : p ∣ solutions.card := by
    rw [← hcard]
    convert! cw
  have fibers (t : Finset α) :
      (solutions.filter fun x => supp x = t).card =
        if goodSupport t then (p - 1) ^ t.card else 0 := by
    by_cases ht : goodSupport t
    · rw [ite_eq_left ht, ← support_fiber (p := p) t]
      congr 1
      ext x
      simp only [solutions, mem_filter, mem_univ, true_and, roots]
      exact ⟨And.right, fun hx => ⟨hx ▸ ht, hx⟩⟩
    · rw [ite_eq_right ht]
      apply card_eq_zero.mpr
      apply eq_empty_iff_forall_notMem.mpr
      intro x hx
      obtain ⟨sol, hsupp⟩ := mem_filter.mp hx
      have hg := (roots x).mp (mem_filter.mp sol).2
      exact ht (hsupp ▸ hg)
  -- A support of size k contributes (p - 1)^k roots, hence (-1)^k modulo p.
  have partition : solutions.card = ∑ t : Finset α, (solutions.filter fun x => supp x = t).card :=
    card_eq_sum_card_fiberwise fun _ _ => mem_univ _
  rw [partition, sum_congr rfl fun t _ => fibers t] at cwFin
  have cast := (CharP.cast_eq_zero_iff (ZMod p) p _).mpr cwFin
  have hp := (Fact.out : p.Prime).one_le
  simpa [goodSupport, Nat.cast_ite, Nat.cast_sub hp] using cast

end Field

private lemma signed_count (s : Finset ι) (a b : ι → ZMod p)
    (hs : 3 * (p-1) < s.card) :
    ∑ t ∈ s.powerset, (if p ∣ t.card ∧ ∑ i ∈ t, a i = 0 ∧ ∑ i ∈ t, b i = 0
      then (-1 : ZMod p) ^ t.card else 0) = 0 := by
  classical
  let emb : s ↪ ι := Function.Embedding.subtype _
  have univ_map : (univ : Finset s).map emb = s := attach_map_val
  refine Eq.trans ?_ (field_count (fun i : s => a i) (fun i : s => b i) (by simpa using hs))
  symm
  apply sum_bij (fun t _ => t.map emb)
  · intro t _
    exact mem_powerset.mpr ((map_subset_map.mpr (subset_univ t)).trans univ_map.subset)
  · intro t _ u _ h
    exact (map_injective emb) h
  · intro u hu
    have h : u ⊆ (univ : Finset s).map emb := univ_map.symm ▸ mem_powerset.mp hu
    obtain ⟨t, _, rfl⟩ := subset_map_iff.mp h
    exact ⟨t, mem_univ _, rfl⟩
  · intro t _
    simp [emb]

private noncomputable def good (f : ι → ZMod p × ZMod p) (s : Finset ι) (k : ℕ) :
    Finset (Finset ι) := by
  classical exact (s.powersetCard k).filter fun t => ∑ i ∈ t, f i = 0

private lemma mem_good {f : ι → ZMod p × ZMod p} {s t : Finset ι} {k : ℕ} :
    t ∈ good f s k ↔ t ⊆ s ∧ t.card = k ∧ ∑ i ∈ t, f i = 0 := by
  classical simp [good, and_assoc]

private noncomputable def N (f : ι → ZMod p × ZMod p) (s : Finset ι) (k : ℕ) : ZMod p :=
  (good f s k).card

private lemma count_as_sum (f : ι → ZMod p × ZMod p) (s : Finset ι) (k : ℕ) :
    N f s k = ∑ t ∈ s.powerset, if t.card = k ∧ ∑ i ∈ t, f i = 0 then 1 else 0 := by
  classical
  rw [← sum_filter]
  simp only [sum_const, nsmul_eq_mul, mul_one, N]
  congr 2
  ext t
  simp [mem_good]

private lemma count_zero (f : ι → ZMod p × ZMod p) (s : Finset ι) : N f s 0 = 1 := by
  classical
  have hh : good f s 0 = {∅} := by ext t; simp [mem_good]; grind
  simp [N, hh]

private lemma count_empty {f : ι → ZMod p × ZMod p} {s : Finset ι} {k : ℕ}
    (h : ∀ t ⊆ s, t.card = k → ∑ i ∈ t, f i ≠ 0) : N f s k = 0 := by
  have : good f s k = ∅ := eq_empty_iff_forall_notMem.mpr fun t ht => by
    obtain ⟨ht, hcard, hz⟩ := mem_good.mp ht
    exact h t ht hcard hz
  simp [N, this]

private lemma count_large (f : ι → ZMod p × ZMod p) (s : Finset ι) {k : ℕ} (h : s.card < k) :
    N f s k = 0 :=
  count_empty fun _ ht hcard => False.elim (by have := card_le_card ht; omega)

private lemma good_witness {f : ι → ZMod p × ZMod p} {s : Finset ι} {k : ℕ}
    (h : N f s k ≠ 0) : ∃ t ⊆ s, t.card = k ∧ ∑ i ∈ t, f i = 0 := by
  by_contra! hn
  exact h (count_empty hn)

-- Count the possible multiples of p by alternating signs.
private theorem reiher (f : ι → ZMod p × ZMod p) (s : Finset ι) (ho : Odd p)
    (hl : 3*(p-1) < s.card) (hu : s.card < 4*p) :
    1 - N f s p + N f s (2*p) - N f s (3*p) = 0 := by
  classical
  rw [← count_zero f s]
  simp only [count_as_sum, ← sum_sub_distrib, ← sum_add_distrib]
  convert signed_count s (fun i => (f i).1) (fun i => (f i).2) hl using 1
  apply sum_congr rfl
  intro t ht
  have hlt := (card_le_card (mem_powerset.mp ht)).trans_lt hu
  have hpos := (Fact.out : p.Prime).pos
  have hz : (∑ i ∈ t, f i = 0) ↔ (∑ i ∈ t, (f i).1 = 0 ∧ ∑ i ∈ t, (f i).2 = 0) := by
    rw [← Prod.fst_sum, ← Prod.snd_sum]
    exact Prod.ext_iff
  by_cases h : p ∣ t.card
  · obtain ⟨m, hm⟩ := h
    have hm4 : m < 4 := by
      by_contra! hge
      have := Nat.mul_le_mul_left p hge
      omega
    interval_cases m <;>
      simp_all [Nat.mul_comm p, pow_mul, ho.neg_one_pow, show p ≠ 0 by omega,
        show p ≠ 2*p by omega, show p ≠ 3*p by omega, show 2*p ≠ 3*p by omega, ne_of_lt hpos] <;> split_ifs <;> norm_num
  · have h0 : t.card ≠ 0 := fun he => h (he ▸ dvd_zero p)
    have h1 : t.card ≠ p := fun he => h (he ▸ dvd_refl p)
    have h2 : t.card ≠ 2*p := fun he => h (he ▸ dvd_mul_left p 2)
    have h3 : t.card ≠ 3*p := fun he => h (he ▸ dvd_mul_left p 3)
    simp [h0,h1,h2,h3,h]

-- Interchange the counts of nested subsets. Each fixed k-set has a binomial number of extensions.
private lemma lift_count (f : ι → ZMod p × ZMod p) (s : Finset ι) (k m : ℕ) (hkm : k ≤ m) :
    ∑ u ∈ s.powersetCard m, N f u k =
      ((s.card-k).choose (m-k) : ZMod p) * N f s k := by
  classical
  have row (u : Finset ι) (hu : u ∈ s.powersetCard m) :
      N f u k = ∑ t ∈ good f s k, if t ⊆ u then 1 else 0 := by
    rw [← sum_filter]
    simp only [N, sum_const, nsmul_eq_mul, mul_one]
    congr 2
    ext t
    simp only [mem_good, mem_filter]
    have hus := (mem_powersetCard.mp hu).1
    tauto_set
  rw [sum_congr rfl row, sum_comm]
  have col (t : Finset ι) (ht : t ∈ good f s k) :
      (∑ u ∈ s.powersetCard m, if t ⊆ u then (1 : ZMod p) else 0) =
      ((s.card-k).choose (m-k) : ZMod p) := by
    obtain ⟨hts, htk, _⟩ := mem_good.mp ht
    rw [← sum_filter, sum_const, nsmul_eq_mul, mul_one,
      card_filter_powersetCard_subset t s m hts (htk.trans_le hkm), htk]
  rw [sum_congr rfl col, sum_const, nsmul_eq_mul, mul_comm]
  rfl

private lemma choose_digit {a b c : ℕ} (hc : c < p) :
    (((a*p+c).choose (b*p+c) : ℕ) : ZMod p) = a.choose b := by
  have h := Choose.choose_modEq_choose_mod_mul_choose_div_nat (p := p) (n := a*p+c) (k := b*p+c)
  apply (ZMod.natCast_eq_natCast_iff ..).mpr
  simpa [Nat.add_comm (_*p) c, Nat.add_mul_mod_self_right, Nat.mod_eq_of_lt hc,
    Nat.add_mul_div_right, (Fact.out : p.Prime).pos, Nat.div_eq_of_lt hc] using h

private lemma lifted (f : ι → ZMod p × ZMod p) (s : Finset ι) (ho : Odd p)
    (h3 : 3 ≤ p) (hs : s.card = 4*p-2) :
    3 - 2*N f s p + N f s (2*p) = 0 := by
  classical
  let m := 3 * p - 2
  have p_le_m : p ≤ m := by
    dsimp [m]
    omega
  have two_p_le_m : 2 * p ≤ m := by
    dsimp [m]
    omega
  have each (u : Finset ι) (hu : u ∈ s.powersetCard m) :
      1 - N f u p + N f u (2*p) = 0 := by
    have hcard := (mem_powersetCard.mp hu).2
    dsimp [m] at hcard
    have noThree : N f u (3 * p) = 0 :=
      count_large f u (by omega)
    have alternating := reiher f u ho (by omega) (by omega)
    simpa [noThree] using alternating
  have hsum := sum_eq_zero each
  simp only [sum_add_distrib, sum_sub_distrib, sum_const, nsmul_eq_mul, mul_one, card_powersetCard,
    lift_count f s p m p_le_m, lift_count f s (2 * p) m two_p_le_m, hs] at hsum
  dsimp [m] at hsum
  have hc : p-2 < p := by omega
  have hd (x y : ℕ) := choose_digit (a := x) (b := y) hc
  rw [show 4*p-2 = 3*p+(p-2) by omega, show 3*p-2 = 2*p+(p-2) by omega,
      show 3*p+(p-2)-p = 2*p+(p-2) by omega,
      show 2*p+(p-2)-p = 1*p+(p-2) by omega,
      show 3*p+(p-2)-2*p = 1*p+(p-2) by omega,
      show 2*p+(p-2)-2*p = 0*p+(p-2) by omega, hd, hd, hd] at hsum
  norm_num [Nat.choose] at hsum
  exact hsum

private lemma add_dummy [DecidableEq ι] (f : ι → ZMod p × ZMod p) (s : Finset ι)
    {j : ι} (hj : j ∉ s) (hf : f j = 0) (k : ℕ) :
    N f (insert j s) (k+1) = N f s (k+1) + N f s k := by
  classical
  simp only [count_as_sum, sum_powerset_insert hj]
  congr 1
  apply sum_congr rfl
  intro t ht
  have h := notMem_mono (mem_powerset.mp ht) hj
  simp [card_insert_of_notMem h, sum_insert h, hf]

private lemma two_count (f : ι → ZMod p × ZMod p) (s : Finset ι) (ho : Odd p)
    (hl : 3*(p-1) < s.card) (hu : s.card < 3*p)
    (hn : ∀ t ⊆ s, t.card = p → ∑ i ∈ t, f i ≠ 0) : N f s (2*p) = -1 := by
  have h := reiher f s ho hl (by omega)
  rw [count_large f s hu, count_empty hn] at h
  linear_combination h

-- A zero-sum 3p-set would contain a zero-sum 2p-set after one index is removed.
private lemma no_three (f : ι → ZMod p × ZMod p) (s : Finset ι) (ho : Odd p)
    (hn : ∀ t ⊆ s, t.card = p → ∑ i ∈ t, f i ≠ 0) : N f s (3*p) = 0 := by
  classical
  apply count_empty
  intro t hts ht hzero
  have hp := (Fact.out : p.Prime).two_le
  have enough : 3 * p - 1 ≤ t.card := by omega
  obtain ⟨u, hut, hu⟩ := exists_subset_card_eq (s := t) enough
  have noPSetInU (v : Finset ι) (hv : v ⊆ u) (hvc : v.card = p) :
      ∑ i ∈ v, f i ≠ 0 :=
    hn v ((hv.trans hut).trans hts) hvc
  have hCount := two_count f u ho (by omega) (by omega) noPSetInU
  have nonzero : N f u (2 * p) ≠ 0 := by
    rw [hCount]
    exact neg_ne_zero.mpr one_ne_zero
  obtain ⟨v, hvu, hv, hvz⟩ := good_witness nonzero
  have hvt := hvu.trans hut
  have restCard : (t \ v).card = p := by
    rw [card_sdiff_of_subset hvt]
    omega
  have restSum : ∑ i ∈ t \ v, f i = 0 := by
    rw [sum_sdiff_eq_sub hvt, hzero, hvz, sub_zero]
  exact hn (t \ v) (sdiff_subset.trans hts) restCard restSum

-- Given a zero-sum r-set A, the zero-sum (r+k)-sets containing it correspond
-- to the zero-sum k-sets in its complement.
private lemma extensions (f : ι → ZMod p × ZMod p) {s a : Finset ι} (ha : a ⊆ s)
    (hz : ∑ i ∈ a, f i = 0) (k : ℕ) [DecidableEq ι] :
    ((good f s (a.card+k)).filter (a ⊆ ·)).card = (good f (s \ a) k).card := by
  classical
  apply card_bij (fun e _ => e \ a)
  · intro e he
    obtain ⟨he, hae⟩ := mem_filter.mp he
    obtain ⟨hes, hec, hez⟩ := mem_good.mp he
    apply mem_good.mpr
    refine ⟨?_, ?_, ?_⟩
    · intro i hi
      obtain ⟨hie, hia⟩ := mem_sdiff.mp hi
      exact mem_sdiff.mpr ⟨hes hie, hia⟩
    · rw [card_sdiff_of_subset hae, hec]
      omega
    · rw [sum_sdiff_eq_sub hae, hez, hz, sub_zero]
  · intro e he u hu h
    have hae := (mem_filter.mp he).2
    have hau := (mem_filter.mp hu).2
    simpa [sdiff_union_of_subset hae, sdiff_union_of_subset hau] using congrArg (· ∪ a) h
  · intro u hu
    obtain ⟨hus, huc, huz⟩ := mem_good.mp hu
    have hdis : Disjoint u a := sdiff_disjoint.mono_left hus
    refine ⟨u ∪ a, mem_filter.mpr ⟨mem_good.mpr ⟨union_subset (hus.trans sdiff_subset) ha, ?_, ?_⟩,
      subset_union_right⟩, union_sdiff_cancel_right hdis⟩
    · rw [card_union_of_disjoint hdis, huc, Nat.add_comm]
    · rw [sum_union hdis, huz, hz, add_zero]

-- Inside a zero-sum set, complementation exchanges the two complementary sizes.
private lemma complement_count (f : ι → ZMod p × ZMod p) (s : Finset ι)
    (hz : ∑ i ∈ s, f i = 0) {k l : ℕ} (hkl : s.card = k+l) :
    N f s k = N f s l := by
  classical
  have swap (a b : ℕ) (hab : s.card = a+b) (t : Finset ι) (ht : t ∈ good f s a) :
      s \ t ∈ good f s b := by
    obtain ⟨hts, htc, htz⟩ := mem_good.mp ht
    apply mem_good.mpr
    refine ⟨sdiff_subset, ?_, ?_⟩
    · rw [card_sdiff_of_subset hts, htc]
      omega
    · rw [sum_sdiff_eq_sub hts, hz, htz, sub_zero]
  unfold N
  congr 1
  apply card_bij (fun t _ => s \ t) (swap k l hkl)
  · intro a ha b hb h
    simpa only [Finset.sdiff_sdiff_eq_self (mem_good.mp ha).1, Finset.sdiff_sdiff_eq_self (mem_good.mp hb).1]
      using congrArg (s \ ·) h
  · intro b hb
    exact ⟨s \ b, swap l k (by omega) b hb, Finset.sdiff_sdiff_eq_self (mem_good.mp hb).1⟩

-- Double count flags A ⊆ E with |A|=p-1, |E|=3p-1 and both sums zero.
private lemma flag_count (f : ι → ZMod p × ZMod p) (s : Finset ι) (ho : Odd p)
    (hs : s.card = 4*p-3) (hn : ∀ t ⊆ s, t.card = p → ∑ i ∈ t, f i ≠ 0) :
    N f s (p-1) = N f s (3*p-1) := by
  classical
  have hp := (Fact.out : p.Prime).two_le
  let A := good f s (p-1)
  let E := good f s (3*p-1)
  have row (a : Finset ι) (ha : a ∈ A) :
      (∑ e ∈ E, if a ⊆ e then (1 : ZMod p) else 0) = -1 := by
    obtain ⟨has, hac, haz⟩ := mem_good.mp ha
    have hc : (s \ a).card = 3*p-2 := by rw [card_sdiff_of_subset has]; omega
    have h := two_count f (s \ a) ho (by omega) (by omega)
      (fun t ht => hn t (ht.trans sdiff_subset))
    rw [← sum_filter, sum_const, nsmul_eq_mul, mul_one]
    dsimp [E]
    rw [show 3*p-1 = a.card+2*p by omega, extensions f has haz]
    exact h
  have col (e : Finset ι) (he : e ∈ E) :
      (∑ a ∈ A, if a ⊆ e then (1 : ZMod p) else 0) = -1 := by
    obtain ⟨hes, hec, hez⟩ := mem_good.mp he
    have heq : A.filter (· ⊆ e) = good f e (p-1) := by
      ext t
      simp only [A, mem_filter, mem_good]
      tauto_set
    rw [← sum_filter, heq, sum_const, nsmul_eq_mul, mul_one]
    change N f e (p-1) = -1
    rw [complement_count f e hez (k := p-1) (l := 2*p) (by omega)]
    exact two_count f e ho (by omega) (by omega) (fun t ht => hn t (ht.trans hes))
  have h := sum_comm (s := A) (t := E) (f := fun a e => if a ⊆ e then (1 : ZMod p) else 0)
  rw [sum_congr rfl row, sum_congr rfl col] at h
  simpa [N, A, E] using h

private theorem prime_fresh [DecidableEq ι] (f : ι → ZMod p × ZMod p) (s : Finset ι)
    {j : ι} (hj : j ∉ s) (hf : f j = 0) (ho : Odd p) (hs : s.card = 4*p-3) :
    ∃ t ⊆ s, t.card = p ∧ ∑ i ∈ t, f i = 0 := by
  classical
  by_contra! hn
  have hp := (Fact.out : p.Prime).two_le
  have h3 : 3 ≤ p := by
    obtain ⟨q, hq⟩ := ho
    omega
  have hN1 := count_empty hn
  have hN3 := no_three f s ho hn
  have hN2 : N f s (2*p) = -1 := by
    have h := reiher f s ho (by omega) (by omega)
    rw [hN1,hN3] at h
    linear_combination h
  have hfl := flag_count f s ho hs hn
  have hcard : (insert j s).card = 4*p-2 := by rw [card_insert_of_notMem hj]; omega
  have h₁ := reiher f (insert j s) ho (by omega) (by omega)
  have h₂ := lifted f (insert j s) ho h3 hcard
  have ins (k : ℕ) (hk : 0 < k) :
      N f (insert j s) k = N f s k + N f s (k-1) := by
    obtain ⟨l,rfl⟩ := Nat.exists_eq_succ_of_ne_zero hk.ne'
    exact add_dummy f s hj hf l
  rw [ins p (by omega), ins (2*p) (by omega), ins (3*p) (by omega), hN1,hN2,hN3] at h₁
  rw [ins p (by omega), ins (2*p) (by omega), hN1,hN2] at h₂
  -- The two congruences and the flag identity leave the constant 2.
  have htwo : (2 : ZMod p) = 0 := by
    linear_combination h₂ - h₁ + hfl
  have hd : p ∣ 2 := by
    apply (CharP.cast_eq_zero_iff (ZMod p) p 2).mp
    simpa using htwo
  have upper : p ≤ 2 := Nat.le_of_dvd (by decide : 0 < 2) hd
  exact (not_le_of_gt h3) upper

-- In characteristic two, the same signed count gives a different argument.
-- If no pair sums to zero, every four-element subset must itself sum to zero.
private theorem five_mod_two (f : ι → ZMod 2 × ZMod 2) (s : Finset ι)
    (hs : s.card = 5) :
    ∃ t ⊆ s, t.card = 2 ∧ ∑ i ∈ t, f i = 0 := by
  classical
  by_contra! noPair
  have four_zero (u : Finset ι) (hus : u ⊆ s) (hu : u.card = 4) :
      ∑ i ∈ u, f i = 0 := by
    by_contra hsum
    have parity := signed_count u (fun i => (f i).1) (fun i => (f i).2) (by omega)
    have weight (t : Finset ι) (ht : t ∈ u.powerset) :
        (if 2 ∣ t.card ∧ ∑ i ∈ t, (f i).1 = 0 ∧ ∑ i ∈ t, (f i).2 = 0
         then (-1 : ZMod 2) ^ t.card else 0) =
        (if t = ∅ then 1 else 0) := by
      by_cases empty : t = ∅
      · subst t
        simp
      rw [ite_eq_right empty]
      apply ite_eq_right
      rintro ⟨evenCard, hx, hy⟩
      have hz : ∑ i ∈ t, f i = 0 := by
        apply Prod.ext
        · simpa [Prod.fst_sum] using hx
        · simpa [Prod.snd_sum] using hy
      have htu := mem_powerset.mp ht
      by_cases full : t = u
      · exact hsum (full ▸ hz)
      have smaller : t.card < u.card :=
        card_lt_card (ssubset_of_subset_of_ne htu full)
      have positive : 0 < t.card :=
        card_pos.mpr (nonempty_iff_ne_empty.mpr empty)
      have pairCard : t.card = 2 := by omega
      exact noPair t (htu.trans hus) pairCard hz
    rw [sum_congr rfl weight] at parity
    simp at parity

  -- Removing each index in turn shows that every vector equals the entire sum.
  have value_eq_total (x : ι) (hx : x ∈ s) : f x = ∑ i ∈ s, f i := by
    have remaining : (s.erase x).card = 4 := by
      rw [card_erase_of_mem hx, hs]
    have zeroRest := four_zero (s.erase x) (erase_subset x s) remaining
    calc
      f x = f x + ∑ i ∈ s.erase x, f i := by rw [zeroRest, add_zero]
      _ = ∑ i ∈ s, f i := add_sum_erase _ _ hx

  obtain ⟨t, hts, ht⟩ := exists_subset_card_eq (s := s) (show 2 ≤ s.card by omega)
  apply noPair t hts ht
  calc
    ∑ i ∈ t, f i = ∑ _i ∈ t, (∑ x ∈ s, f x) :=
      sum_congr rfl fun i hi => value_eq_total i (hts hi)
    _ = 2 • (∑ x ∈ s, f x) := by rw [sum_const, ht]
    _ = 0 := by rw [two_nsmul, ZModModule.add_self]

private theorem prime_case (f : ι → ZMod p × ZMod p) (s : Finset ι) (hs : s.card = 4*p-3) :
    ∃ t ⊆ s, t.card = p ∧ ∑ i ∈ t, f i = 0 := by
  classical
  rcases (Fact.out : p.Prime).eq_two_or_odd with he | ho
  · subst p
    exact five_mod_two f s (by simpa using hs)
  · let emb : ι ↪ Option ι := Function.Embedding.some
    let g : Option ι → ZMod p × ZMod p := fun x => x.elim 0 f
    have hj : none ∉ s.map emb := by simp [emb]
    have zeroDummy : g none = 0 := rfl
    have mappedSize : (s.map emb).card = 4 * p - 3 := by
      rw [card_map, hs]
    obtain ⟨t, ht, hcard, hz⟩ :=
      prime_fresh g (s.map emb) hj zeroDummy (Nat.odd_iff.mpr ho) mappedSize
    obtain ⟨u, hus, rfl⟩ := subset_map_iff.mp ht
    refine ⟨u, hus, ?_, ?_⟩
    · simpa only [card_map] using hcard
    · simpa [g, emb] using hz

-- Multiplying the sum of the integral quotients recovers the sum of the blocks.
private lemma combine_divisibility {α : Type*} (blocks : Finset α) (v : α → ℤ)
    {m n : ℤ} (eachDiv : ∀ b ∈ blocks, n ∣ v b)
    (quotDiv : m ∣ ∑ b ∈ blocks, v b / n) :
    m * n ∣ ∑ b ∈ blocks, v b := by
  obtain ⟨w, hw⟩ := quotDiv
  refine ⟨w, ?_⟩
  calc
    ∑ b ∈ blocks, v b = ∑ b ∈ blocks, (v b / n) * n := by
      apply sum_congr rfl
      intro b hb
      exact (Int.ediv_mul_cancel (eachDiv b hb)).symm
    _ = (∑ b ∈ blocks, v b / n) * n := (sum_mul ..).symm
    _ = (m * w) * n := by rw [hw]
    _ = (m * n) * w := by ring

-- Work with integral representatives so that block sums can be divided before reducing
-- modulo the other factor. The disjoint-block induction follows Mathlib's proof of EGZ.
private theorem integer_version (n : ℕ) {s : Finset ι} (a : Fin 2 → ι → ℤ)
    (hs : 4*n-3 ≤ s.card) :
    ∃ t ⊆ s, t.card = n ∧ ∀ j, (n : ℤ) ∣ ∑ i ∈ t, a j i := by
  classical
  induction n using Nat.prime_composite_induction generalizing ι with
  | zero => exact ⟨∅, by simp⟩
  | one => simpa using exists_subset_card_eq hs
  | prime p hp =>
    have := Fact.mk hp
    obtain ⟨u, hus, hu⟩ := exists_subset_card_eq hs
    let f (i : ι) : ZMod p × ZMod p := (a 0 i, a 1 i)
    obtain ⟨t, htu, ht, hz⟩ := prime_case f u hu
    refine ⟨t, htu.trans hus, ht, ?_⟩
    intro j
    rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum]
    fin_cases j
    · simpa [f, Prod.fst_sum] using congrArg Prod.fst hz
    · simpa [f, Prod.snd_sum] using congrArg Prod.snd hz
  | composite m hm ihm n hn ihn =>
    suffices ∀ k ≤ 4*m-3, ∃ A : Finset (Finset ι), A.card = k ∧
        (A : Set (Finset ι)).Pairwise _root_.Disjoint ∧
        ∀ ⦃t⦄, t ∈ A → t ⊆ s ∧ t.card = n ∧ ∀ j, (n : ℤ) ∣ ∑ i ∈ t, a j i by
      obtain ⟨A, hAc, hAd, hA⟩ := this _ le_rfl
      let quotient (j : Fin 2) (t : Finset ι) := (∑ i ∈ t, a j i) / n
      obtain ⟨B, hBA, hBc, hB⟩ := ihm quotient hAc.ge
      have disjointB := hAd.mono hBA
      have subsetB : B.biUnion (fun t => t) ⊆ s := by
        apply biUnion_subset.mpr
        intro t ht
        exact (hA (hBA ht)).1
      refine ⟨B.biUnion (fun t => t), subsetB, ?_, ?_⟩
      · calc
          (B.biUnion (fun t => t)).card = ∑ t ∈ B, t.card :=
            card_biUnion disjointB
          _ = B.card * n :=
            sum_const_nat (fun t ht => (hA (hBA ht)).2.1)
          _ = m * n := by rw [hBc]
      · intro j
        rw [sum_biUnion disjointB, Int.natCast_mul]
        apply combine_divisibility B (fun t => ∑ i ∈ t, a j i)
        · intro t ht
          exact (hA (hBA ht)).2.2 j
        · exact hB j
    intro k hk
    induction k with
    | zero => exact ⟨∅, by simp⟩
    | succ k ih =>
      obtain ⟨A, hAc, hAd, hA⟩ := ih (Nat.le_of_succ_le hk)
      have hrem : 4*n-3 ≤ (s \ A.biUnion id).card := by
        calc
          _ ≤ (4*m-k)*n-3 := by gcongr; omega
          _ = (4*(m*n)-3) - ∑ t ∈ A, t.card := by
            rw [tsub_mul, mul_assoc, tsub_right_comm, sum_const_nat (fun t ht => (hA ht).2.1), hAc]
          _ ≤ s.card - (A.biUnion id).card := by gcongr; exact card_biUnion_le
          _ ≤ _ := le_card_sdiff ..
      obtain ⟨u, hu, huc, huz⟩ := ihn a hrem
      have hnew : u ∉ A := by
        intro h
        obtain rfl : n = 0 := by
          simpa [← card_eq_zero, huc] using sdiff_disjoint.mono hu (subset_biUnion_of_mem id h)
        omega
      refine ⟨A.cons u hnew, by rw [card_cons, hAc], ?_, ?_⟩
      · simp only [cons_eq_insert, coe_insert, Set.pairwise_insert_of_symm, mem_coe, ne_eq]
        exact ⟨hAd, fun t ht _ => sdiff_disjoint.mono hu (subset_biUnion_of_mem id ht)⟩
      · simp only [cons_eq_insert, mem_insert, forall_eq_or_imp, and_assoc]
        exact ⟨hu.trans sdiff_subset, huc, huz, hA⟩

end KemnitzCW

theorem problem8 (n : ℕ) (hn : 1 ≤ n)
    (f : Fin (4 * n - 3) → ZMod n × ZMod n) :
    ∃ s : Finset (Fin (4 * n - 3)),
      s.card = n ∧ ∑ i ∈ s, f i = 0 := by
  classical
  have : NeZero n := ⟨Nat.ne_of_gt hn⟩
  let a : Fin 2 → Fin (4 * n - 3) → ℤ :=
    ![fun i => ((f i).1.val : ℤ), fun i => ((f i).2.val : ℤ)]
  have enough : 4 * n - 3 ≤ (univ : Finset (Fin (4 * n - 3))).card := by
    simp
  obtain ⟨s, _, hc, hs⟩ := KemnitzCW.integer_version n a enough
  have reduce (j : Fin 2) : ((∑ i ∈ s, a j i : ℤ) : ZMod n) = 0 :=
    (ZMod.intCast_zmod_eq_zero_iff_dvd _ n).mpr (hs j)
  refine ⟨s, hc, Prod.ext ?_ ?_⟩
  · simpa [a, Prod.fst_sum] using reduce 0
  · simpa [a, Prod.snd_sum] using reduce 1

#print axioms problem8
