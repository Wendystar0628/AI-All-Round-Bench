import Mathlib.Data.Nat.Squarefree
import Mathlib.FieldTheory.Finite.Basic
import Mathlib.LinearAlgebra.Lagrange
import Mathlib.RingTheory.RootsOfUnity.PrimitiveRoots
import Mathlib.Tactic

open Polynomial Finset

private lemma distribution {p r : ℕ} [Fact p.Prime] [Fact r.Prime]
    (hr : 1 < r) (dvd : r ∣ p-1) (D : Finset ℕ)
    (ha : ∀ x : ZMod p, ∑ d ∈ D, x ^ d = D.card * x) (g : ZMod r → ZMod p) :
    ∑ d ∈ D, g d = D.card * g 1 := by
  obtain ⟨u,hu⟩ := IsCyclic.exists_ofOrder_eq_natCard (α := (ZMod p)ˣ)
  rw [Nat.card_eq_fintype_card, ZMod.card_units] at hu
  let z : ZMod p := ↑(u ^ (orderOf u / r))
  have oz : orderOf z = r := by
    unfold z
    rw [orderOf_units,orderOf_pow_orderOf_div (by rw [hu]; have := (Fact.out : p.Prime).two_le; omega)
      (hu.symm ▸ dvd)]
  let P : (ZMod p)[X] := ∑ d ∈ D, X^(d%r)
  have eq : P = C (D.card : ZMod p) * X^1 := by
    apply eq_of_degrees_lt_of_eval_index_eq (range r) (v := fun i => z^i)
    · exact fun i hi j hj => (IsPrimitiveRoot.iff_orderOf.mpr oz).pow_inj (mem_range.mp hi) (mem_range.mp hj)
    · rw [card_range,degree_lt_iff_coeff_zero]
      intro i hi
      simp only [P,finsetSum_coeff,coeff_X_pow]
      exact sum_eq_zero fun d _ => if_neg (by have := Nat.mod_lt d (by omega : r>0); omega)
    · rw [card_range,degree_lt_iff_coeff_zero]
      intro i hi
      rw [coeff_C_mul_X_pow, if_neg (by omega)]
    intro i _
    simp only [P,eval_finsetSum,eval_pow,pow_one,eval_mul,eval_X,eval_C]
    rw [← ha]
    apply sum_congr rfl
    intro d _
    rw [← pow_mul, mul_comm i, pow_mul, ← pow_mul _ i d, mul_comm i, pow_mul]
    rw [← oz,pow_mod_orderOf]
  have h := congrArg (fun Q : (ZMod p)[X] => ∑ i ∈ range r, Q.coeff i * g i) eq
  simp only [P,finsetSum_coeff,coeff_X_pow,coeff_C_mul_X_pow, sum_mul, ite_mul, one_mul, zero_mul] at h
  rw [sum_comm] at h
  simpa [ZMod.val_lt,hr, ← ZMod.val_natCast] using h

private lemma ds {n : ℕ} (hs : Squarefree n) {β : Type*} [AddCommMonoid β] (f : ℕ → β) :
    ∑ d ∈ n.divisors, f d = ∑ s ∈ n.primeFactors.powerset, f (∏ x ∈ s, x) := by
  have h := Nat.sum_divisors_filter_squarefree hs.ne_zero (f := f)
  rw [Nat.divisors_filter_squarefree_of_squarefree hs, Nat.factors_eq] at h
  change _ = ∑ s ∈ n.primeFactorsList.toFinset.powerset, f s.val.prod at h
  rw [Nat.toFinset_factors] at h
  rw [h]
  apply sum_congr rfl
  intro s _
  simp only [prod_eq_multiset_prod, Multiset.map_id']

private lemma step {r : ℕ} [Fact r.Prime] (x : ZMod r) (m : ℕ)
    (h : x^(2^m) = 1) (hx : x ≠ 1) : ∃ k : ℕ, x^k ≠ 1 ∧ (x^k)^2 = 1 := by
  induction m with
  | zero => simp [hx] at h
  | succ m ih =>
    rw [pow_succ, pow_mul] at h
    by_cases e : x^(2^m) = 1
    · exact ih e
    exact ⟨_,e,h⟩

set_option maxHeartbeats 700000 in
theorem problem5 (n p r m : ℕ) (hn : 0 < n) (hs : Squarefree n)
    (hr : r.Prime) (hf : r = 2 ^ (2 ^ m) + 1)
    (hp : p.Prime) (hpn : p ∣ n) (hpr : Nat.ModEq r p 1)
    (ha : ∀ x : ℤ, (n : ℤ) ∣ (∑ d ∈ n.divisors, x ^ d) - (n.divisors.card : ℤ) * x) :
    ∀ d ∈ n.divisors, Nat.ModEq r d 1 := by
  letI : Fact p.Prime := ⟨hp⟩
  letI : Fact r.Prime := ⟨hr⟩
  have dv := (Nat.modEq_iff_dvd' hp.one_le).mp hpr.symm
  have rp := Nat.le_of_dvd (by have := hp.two_le; omega : 0 < p-1) dv
  have two : (2:ZMod p) ≠ 0 := by
    have := hr.two_le
    exact_mod_cast (show ((2 : ℕ):ZMod p) ≠ 0 by
      rw [Ne,ZMod.natCast_eq_zero_iff]
      exact Nat.not_dvd_of_pos_of_lt (by decide) (by omega))
  have nz : (n.divisors.card : ZMod p) ≠ 0 := by
    have c := ds hs (fun _ => (1:ZMod p))
    simpa only [sum_const, nsmul_eq_mul, mul_one, card_powerset,Nat.cast_pow,Nat.cast_ofNat] using
      c.trans_ne (by simp only [sum_const,nsmul_eq_mul,mul_one,card_powerset,Nat.cast_pow,
        Nat.cast_ofNat]; exact pow_ne_zero _ two)
  have H (x : ZMod p) : ∑ d ∈ n.divisors, x ^ d = n.divisors.card * x := by
    have h := (ZMod.intCast_zmod_eq_zero_iff_dvd _ p).mpr
      (dvd_trans (Int.natCast_dvd_natCast.mpr hpn) (ha x.val))
    simpa [sub_eq_zero] using h
  have good (q) (hq : q ∈ n.primeFactors) : (q : ZMod r) = 1 := by
    by_contra bad
    let B := n.primeFactors.erase q
    suffices ∃ g : ZMod r → ZMod p, g 1 = 1 ∧ ∀ s ∈ B.powerset,
        g (↑(∏ x ∈ s, x)) + g (q * ↑(∏ x ∈ s, x)) = 0 by
      obtain ⟨g,one,kill⟩ := this
      have e := distribution hr.one_lt dv _ H g
      rw [one,mul_one,ds hs, ← insert_erase hq,sum_powerset_insert (notMem_erase _ _),
        ← sum_add_distrib] at e
      apply nz
      rw [← e]
      apply sum_eq_zero
      intro s hs'
      rw [prod_insert (show q ∉ s from fun h => notMem_erase _ _ (mem_powerset.mp hs' h)),
        Nat.cast_mul]
      exact kill s hs'
    by_cases z : (q:ZMod r) = 0
    · refine ⟨fun y => if y = 0 then -1 else 1,by simp,?_⟩
      intro s hs'
      have eq := (Nat.prime_dvd_prime_iff_eq hr (Nat.prime_of_mem_primeFactors hq)).mp
        ((ZMod.natCast_eq_zero_iff _ _).mp z)
      have ne : (↑(∏ x ∈ s, x) : ZMod r) ≠ 0 := by
        rw [Nat.cast_prod]
        apply prod_ne_zero_iff.mpr
        intro x hx
        obtain ⟨ne,mem⟩ := mem_erase.mp (mem_powerset.mp hs' hx)
        rw [Ne,ZMod.natCast_eq_zero_iff,Nat.prime_dvd_prime_iff_eq hr (Nat.prime_of_mem_primeFactors mem)]
        exact fun h => ne (h.symm.trans eq)
      simp [ne,z,-Nat.cast_prod]
    obtain ⟨k,hk,hsq⟩ := step (q:ZMod r) (2^m)
      (by rw [show 2^(2^m) = r-1 by rw [hf,Nat.add_sub_cancel]]; exact ZMod.pow_card_sub_one_eq_one z) bad
    let t := (q : ZMod r)^k
    have tt : t*t = 1 := by rw [← sq]; exact hsq
    refine ⟨fun y => (if y^k = 1 then 1 else 0) - (if y^k = t then 1 else 0),
      by simp [show (1:ZMod r) ≠ t from Ne.symm hk], ?_⟩
    intro s _
    have e (y : ZMod r) : t*y = 1 ↔ y = t := by
      constructor
      · intro h
        rw [← one_mul y, ← tt, mul_assoc, h, mul_one]
      · rintro rfl; exact tt
    have e' (y : ZMod r) : t*y = t ↔ y = 1 :=
      mul_eq_left₀ (pow_ne_zero k z)
    simp only [mul_pow,← show t = (q : ZMod r)^k from rfl,e,e']
    ring
  intro d hd
  rw [← ZMod.natCast_eq_natCast_iff, Nat.cast_one]
  have div := Nat.dvd_of_mem_divisors hd
  conv_lhs => rw [← Nat.prod_primeFactors_of_squarefree (hs.squarefree_of_dvd div), Nat.cast_prod]
  exact prod_eq_one fun q hq => good q (Nat.primeFactors_mono div hn.ne' hq)

#print axioms problem5