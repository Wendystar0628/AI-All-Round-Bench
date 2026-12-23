import Mathlib.Tactic
import Mathlib.FieldTheory.Finite.Basic
import Mathlib.LinearAlgebra.Lagrange
import Mathlib.NumberTheory.ArithmeticFunction.Misc
import Mathlib.RingTheory.ZMod.UnitsCyclic
import Mathlib.NumberTheory.Fermat


namespace P5
open Finset

lemma sum_div {R : Type*} [AddCommMonoid R] {n : ℕ} (hn : Squarefree n) (F : ℕ → R) :
    ∑ d ∈ n.divisors, F d = ∑ S ∈ n.primeFactors.powerset, F (∏ q ∈ S, q) := by
  rw [← Nat.divisors_filter_squarefree_of_squarefree hn,
    Nat.sum_divisors_filter_squarefree hn.ne_zero, Nat.factors_eq]
  apply sum_congr rfl
  intro t _
  rw [t.prod_val]; rfl

lemma residue {p r n : ℕ} [Fact p.Prime] (hr : r.Prime) (hrp : r ∣ p - 1)
    (ha : ∀ x : ZMod p, ∑ d ∈ n.divisors, x ^ d = (n.divisors.card : ZMod p) * x)
    (ψ : ZMod r → ZMod p) :
    ∑ d ∈ n.divisors, ψ (d : ZMod r) = (n.divisors.card : ZMod p) * ψ 1 := by
  haveI : Fact r.Prime := ⟨hr⟩
  classical
  obtain ⟨u, hu⟩ : ∃ u : (ZMod p)ˣ, orderOf u = r := by
    apply exists_prime_orderOf_dvd_card r
    rw [ZMod.card_units]; exact hrp
  open Polynomial in
  let P : (ZMod p)[X] := ∑ d ∈ n.divisors, X ^ (d % r)
  have hr1 : 1 < r := hr.one_lt
  have hP : P = Polynomial.C (n.divisors.card : ZMod p) * Polynomial.X := by
    rw [← sub_eq_zero]
    let E : Finset (ZMod p) := (range r).image (fun j => ((u ^ j : (ZMod p)ˣ) : ZMod p))
    have hE : E.card = r := by
      rw [card_image_of_injOn, card_range]
      intro a ha b hb hab
      have h1 : u ^ a = u ^ b := Units.ext hab
      apply pow_injOn_Iio_orderOf (x := u) _ _ h1
      · rw [Set.mem_Iio, hu]; exact mem_range.1 ha
      · rw [Set.mem_Iio, hu]; exact mem_range.1 hb
    apply Polynomial.eq_zero_of_degree_lt_of_eval_finset_eq_zero E
    · rw [hE]
      refine lt_of_le_of_lt (Polynomial.degree_sub_le _ _) (max_lt ?_ ?_)
      · refine lt_of_le_of_lt (Polynomial.degree_sum_le _ _) ?_
        rw [Finset.sup_lt_iff (by exact WithBot.bot_lt_coe r)]
        intro d _
        rw [Polynomial.degree_X_pow]
        exact_mod_cast Nat.mod_lt _ hr.pos
      · refine lt_of_le_of_lt (Polynomial.degree_C_mul_X_le _) ?_
        exact_mod_cast hr1
    · intro x hx
      obtain ⟨j, _, rfl⟩ := mem_image.1 hx
      have h1 : (((u ^ j : (ZMod p)ˣ) : ZMod p)) ^ r = 1 := by
        rw [← Units.val_pow_eq_pow_val, ← pow_mul, mul_comm, pow_mul, ← hu, pow_orderOf_eq_one,
          one_pow, Units.val_one]
      have h2 := ha ((u ^ j : (ZMod p)ˣ) : ZMod p)
      simp only [P, Polynomial.eval_sub, Polynomial.eval_finsetSum, Polynomial.eval_pow,
        Polynomial.eval_X, Polynomial.eval_mul, Polynomial.eval_C]
      rw [← h2, sub_eq_zero]
      refine sum_congr rfl fun d _ => ?_
      conv_rhs => rw [← Nat.mod_add_div d r, pow_add, pow_mul, h1, one_pow, mul_one]
  have hc : ∀ c, (∑ d ∈ n.divisors, if c = d % r then (1 : ZMod p) else 0) =
      if c = 1 then (n.divisors.card : ZMod p) else 0 := by
    intro c
    have := congrArg (fun Q => Polynomial.coeff Q c) hP
    simp only [P, Polynomial.finsetSum_coeff, Polynomial.coeff_X_pow, Polynomial.coeff_C_mul,
      Polynomial.coeff_X] at this
    rw [this]
    by_cases h : c = 1
    · simp [h]
    · simp [h, Ne.symm h]
  calc ∑ d ∈ n.divisors, ψ (d : ZMod r)
      = ∑ d ∈ n.divisors, ∑ c ∈ range r, ψ (c : ZMod r) * (if c = d % r then (1 : ZMod p) else 0) := by
        refine sum_congr rfl fun d _ => ?_
        rw [sum_eq_single (d % r)]
        · rw [if_pos rfl, mul_one, ZMod.natCast_mod]
        · intro c _ h; rw [if_neg h, mul_zero]
        · intro h; exact absurd (mem_range.2 (Nat.mod_lt _ hr.pos)) h
    _ = ∑ c ∈ range r, ψ (c : ZMod r) * (if c = 1 then (n.divisors.card : ZMod p) else 0) := by
        rw [sum_comm]
        refine sum_congr rfl fun c _ => ?_
        rw [← mul_sum, hc]
    _ = (n.divisors.card : ZMod p) * ψ 1 := by
        rw [sum_eq_single 1]
        · rw [if_pos rfl, Nat.cast_one, mul_comm]
        · intro c _ h; rw [if_neg h, mul_zero]
        · intro h; exact absurd (mem_range.2 hr1) h

lemma main {p r n : ℕ} [Fact p.Prime] (hr : r.Prime) (hrp : r ∣ p - 1) (hn : Squarefree n)
    (ha : ∀ x : ZMod p, ∑ d ∈ n.divisors, x ^ d = (n.divisors.card : ZMod p) * x)
    (ψ : ZMod r → ZMod p) (s : ℕ → ZMod p) (h1 : ψ 1 = 1)
    (hs : ∀ S ⊆ n.primeFactors, ψ ((∏ q ∈ S, q : ℕ) : ZMod r) = ∏ q ∈ S, s q) :
    ∏ q ∈ n.primeFactors, (1 + s q) = 2 ^ n.primeFactors.card := by
  have h := residue hr hrp ha ψ
  have hk : n.divisors.card = 2 ^ n.primeFactors.card := by
    have := sum_div hn (fun _ => 1)
    simpa using this
  rw [h1, mul_one, hk, sum_div hn (fun d => ψ (d : ZMod r))] at h
  rw [prod_one_add, sum_congr rfl fun S hS => (hs S (mem_powerset.1 hS)).symm, h]
  push_cast; rfl

end P5

theorem problem5 (n p r m : ℕ) (hn : 0 < n) (hs : Squarefree n)
    (hr : r.Prime) (hf : r = 2 ^ (2 ^ m) + 1)
    (hp : p.Prime) (hpn : p ∣ n) (hpr : Nat.ModEq r p 1)
    (ha : ∀ x : ℤ, (n : ℤ) ∣ (∑ d ∈ n.divisors, x ^ d) - (n.divisors.card : ℤ) * x) :
    ∀ d ∈ n.divisors, Nat.ModEq r d 1 := by
  classical
  haveI : Fact p.Prime := ⟨hp⟩
  haveI : Fact r.Prime := ⟨hr⟩
  have hrp : r ∣ p - 1 := (Nat.modEq_iff_dvd' hp.one_lt.le).1 hpr.symm
  have hr3 : 3 ≤ r := by
    rw [hf]
    have : 2 ^ 1 ≤ 2 ^ (2 ^ m) := Nat.pow_le_pow_right (by norm_num) (Nat.one_le_two_pow)
    omega
  have hp3 : 3 < p := by
    have := Nat.le_of_dvd (by have := hp.two_le; omega) hrp
    omega
  have h2 : (2 : ZMod p) ≠ 0 := by
    intro h
    have : ((2 : ℕ) : ZMod p) = 0 := by exact_mod_cast h
    rw [ZMod.natCast_eq_zero_iff] at this
    have := Nat.le_of_dvd (by norm_num) this
    omega
  have h2r : (1 : ZMod r) ≠ -1 := by
    intro h
    have h' : ((2 : ℕ) : ZMod r) = 0 := by
      push_cast; linear_combination h
    rw [ZMod.natCast_eq_zero_iff] at h'
    have := Nat.le_of_dvd (by norm_num) h'
    omega
  have hax : ∀ x : ZMod p, ∑ d ∈ n.divisors, x ^ d = (n.divisors.card : ZMod p) * x := by
    intro x
    obtain ⟨y, rfl⟩ := ZMod.intCast_surjective x
    have h : ((p : ℕ) : ℤ) ∣ (∑ d ∈ n.divisors, y ^ d) - (n.divisors.card : ℤ) * y :=
      (Int.natCast_dvd_natCast.2 hpn).trans (ha y)
    rw [← ZMod.intCast_zmod_eq_zero_iff_dvd] at h
    push_cast at h
    exact sub_eq_zero.1 h
  -- r does not divide n
  have hrn : r ∉ n.primeFactors := by
    intro hmem
    have h := P5.main hr hrp hs hax (fun c => if c = 0 then 0 else 1)
      (fun q => if q = r then 0 else 1) (by simp) (by
        intro S hS
        simp only [Nat.cast_prod]
        by_cases hrS : r ∈ S
        · rw [if_pos (Finset.prod_eq_zero hrS (by simp)), Finset.prod_eq_zero hrS (by simp)]
        · rw [if_neg, Finset.prod_eq_one]
          · intro q hq
            rw [if_neg (by rintro rfl; exact hrS hq)]
          · rw [Finset.prod_eq_zero_iff]
            rintro ⟨q, hq, hq0⟩
            rw [ZMod.natCast_eq_zero_iff] at hq0
            have hqp : q.Prime := Nat.prime_of_mem_primeFactors (hS hq)
            rw [(Nat.prime_dvd_prime_iff_eq hr hqp).1 hq0] at hrS
            exact hrS hq)
    rw [← Finset.mul_prod_erase _ _ hmem, if_pos rfl, add_zero, one_mul,
      Finset.prod_congr rfl (g := fun _ => (2 : ZMod p)) (by
        intro q hq
        rw [if_neg (Finset.ne_of_mem_erase hq)]; norm_num), Finset.prod_const,
      ← Finset.card_erase_add_one hmem, pow_succ] at h
    have h3 := pow_ne_zero ((n.primeFactors.erase r).card) h2
    apply h3
    linear_combination -h
  have hq0 : ∀ q ∈ n.primeFactors, (q : ZMod r) ≠ 0 := by
    intro q hq h0
    rw [ZMod.natCast_eq_zero_iff] at h0
    rw [(Nat.prime_dvd_prime_iff_eq hr (Nat.prime_of_mem_primeFactors hq)).1 h0] at hrn
    exact hrn hq
  -- all prime factors are 1 mod r
  have hq1 : ∀ q ∈ n.primeFactors, (q : ZMod r) = 1 := by
    have hex : ∃ e, ∀ q ∈ n.primeFactors, (q : ZMod r) ^ (2 ^ e) = 1 := by
      refine ⟨2 ^ m, fun q hq => ?_⟩
      have := ZMod.pow_card_sub_one_eq_one (hq0 q hq)
      rwa [show r - 1 = 2 ^ (2 ^ m) by omega] at this
    have hspec := Nat.find_spec hex
    rcases h0 : Nat.find hex with _ | t
    · rw [h0] at hspec
      simpa using hspec
    · exfalso
      rw [h0] at hspec
      have hmin := Nat.find_min hex (m := t) (by omega)
      push Not at hmin
      obtain ⟨q1, hq1, hq1'⟩ := hmin
      have hpm : ∀ q ∈ n.primeFactors, (q : ZMod r) ^ (2 ^ t) = 1 ∨ (q : ZMod r) ^ (2 ^ t) = -1 := by
        intro q hq
        apply mul_self_eq_one_iff.1
        rw [← sq, ← pow_mul, ← pow_succ]; exact hspec q hq
      have h := P5.main hr hrp hs hax (fun c => if c ^ (2 ^ t) = 1 then 1 else -1)
        (fun q => if (q : ZMod r) ^ (2 ^ t) = 1 then 1 else -1) (by simp) (by
          intro S hS
          have key : ((((∏ q ∈ S, q : ℕ) : ZMod r)) ^ (2 ^ t) = 1 ∧
              ∏ q ∈ S, (if (q : ZMod r) ^ (2 ^ t) = 1 then (1 : ZMod p) else -1) = 1) ∨
              ((((∏ q ∈ S, q : ℕ) : ZMod r)) ^ (2 ^ t) = -1 ∧
              ∏ q ∈ S, (if (q : ZMod r) ^ (2 ^ t) = 1 then (1 : ZMod p) else -1) = -1) := by
            induction S using Finset.induction_on with
            | empty => left; simp
            | insert a S haS ih =>
              have ih' := ih ((Finset.subset_insert _ _).trans hS)
              have hm := hpm a (hS (Finset.mem_insert_self _ _))
              rw [Finset.prod_insert haS, Finset.prod_insert haS, Nat.cast_mul, mul_pow]
              rcases hm with hm | hm <;> rcases ih' with ⟨i1, i2⟩ | ⟨i1, i2⟩ <;>
                rw [hm, i1, i2] <;> simp [h2r.symm]
          rcases key with ⟨k1, k2⟩ | ⟨k1, k2⟩
          · simp only [k1, k2, if_true]
          · simp only [k1, k2, h2r.symm, if_false])
      rw [Finset.prod_eq_zero hq1 (by rw [if_neg hq1']; ring)] at h
      exact pow_ne_zero _ h2 h.symm
  intro d hd
  rw [← ZMod.natCast_eq_natCast_iff, Nat.cast_one]
  have hdn := Nat.dvd_of_mem_divisors hd
  rw [← Nat.prod_primeFactors_of_squarefree (hs.squarefree_of_dvd hdn), Nat.cast_prod]
  exact Finset.prod_eq_one fun q hq => hq1 q (Nat.primeFactors_mono hdn hn.ne' hq)

#print axioms problem5
