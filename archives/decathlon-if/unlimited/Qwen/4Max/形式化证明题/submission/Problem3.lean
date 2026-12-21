import Mathlib.Analysis.Complex.Polynomial.Basic
import Mathlib.Algebra.Polynomial.Splits
import Mathlib.Algebra.Field.GeomSum
import Mathlib.RingTheory.Int.Basic
import Mathlib.Tactic.LinearCombination

open Polynomial Finset

-- A finite geometric-sum bound: ∑_{j=0}^{m-1} (1/9)^{j+1} ≤ 1/8.
lemma geom_bound (m : ℕ) : ∑ j ∈ range m, (1 / 9 : ℝ) ^ (j + 1) ≤ 1 / 8 := by
  have h : ∑ j ∈ range m, (1 / 9 : ℝ) ^ (j + 1) =
      (1 / 9) * ∑ j ∈ range m, (1 / 9 : ℝ) ^ j := by
    rw [mul_sum]
    apply sum_congr rfl; intro j _; ring
  rw [h]
  have hsum : ∑ j ∈ range m, (1 / 9 : ℝ) ^ j = ((1 / 9 : ℝ) ^ m - 1) / (1 / 9 - 1) := by
    rw [geom_sum_eq] <;> norm_num
  rw [hsum]
  have h9 : (1 / 9 : ℝ) * (((1 / 9 : ℝ) ^ m - 1) / (1 / 9 - 1)) =
      (1 - (1 / 9 : ℝ) ^ m) / 8 := by ring
  rw [h9]
  have : 0 ≤ (1 / 9 : ℝ) ^ m := by positivity
  linarith

-- If every element of a nonempty multiset of complex numbers has norm > 1,
-- then the norm of the product is > 1.
lemma multiset_norm_prod_gt_one (s : Multiset ℂ)
    (h : ∀ z ∈ s, 1 < ‖z‖) (hne : s ≠ 0) :
    1 < ‖s.prod‖ := by
  induction s using Multiset.induction_on with
  | empty => contradiction
  | cons a s ih =>
    rw [Multiset.prod_cons, norm_mul]
    have ha : 1 < ‖a‖ := h a (Multiset.mem_cons_self a s)
    have hs : 1 ≤ ‖s.prod‖ := by
      by_cases hs0 : s = 0
      · simp [hs0]
      · exact le_of_lt (ih (fun z hz => h z (Multiset.mem_cons.mpr (Or.inr hz))) hs0)
    calc (1 : ℝ) < ‖a‖ := ha
      _ ≤ ‖a‖ * ‖s.prod‖ := le_mul_of_one_le_right (norm_nonneg a) hs

-- Every complex root of a digit-polynomial has real part < 9.
lemma root_re_lt_nine (f : ℤ[X]) (hf0 : f ≠ 0)
    (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (α : ℂ) (hroot : aeval α f = 0) :
    α.re < 9 := by
  by_contra hre
  push Not at hre
  have hα0 : α ≠ 0 := by
    intro h
    rw [h, Complex.zero_re] at hre
    norm_num at hre
  have hn1 : 1 ≤ f.natDegree := by
    by_contra h
    have h0 : f.natDegree = 0 := by omega
    have hfC : f = C (f.coeff 0) := eq_C_of_natDegree_eq_zero h0
    have hc0 : f.coeff 0 = 0 := by
      have h := hroot
      rw [hfC, aeval_C] at h
      simpa using h
    exact hf0 (by rw [hfC, hc0, C_0])
  obtain ⟨e, he⟩ : ∃ e, f.natDegree = e + 1 := ⟨f.natDegree - 1, by omega⟩
  have hαnorm : (9 : ℝ) ≤ ‖α‖ := le_trans hre (Complex.re_le_norm α)
  set β := α⁻¹ with hβdef
  have hβ : α * β = 1 := by
    rw [hβdef]
    field_simp
  have hβnorm : ‖β‖ ≤ 1 / 9 := by
    have h : ‖β‖ = ‖α‖⁻¹ := by rw [hβdef, norm_inv]
    rw [h, inv_eq_one_div]
    exact one_div_le_one_div_of_le (by norm_num) hαnorm
  have hlead : 1 ≤ f.coeff (e + 1) := by
    have hd := (hdigit (e + 1)).1
    have hne : f.coeff (e + 1) ≠ 0 := by
      have h : f.coeff f.natDegree ≠ 0 := Polynomial.leadingCoeff_ne_zero.mpr hf0
      rwa [he] at h
    omega
  have hsum : ∑ i ∈ range (e + 1 + 1), (f.coeff i : ℂ) * α ^ i * β ^ e = 0 := by
    have h := aeval_eq_sum_range (R := ℤ) (S := ℂ) (p := f) α
    rw [hroot, he] at h
    have h2 : ∑ i ∈ range (e + 1 + 1), (f.coeff i : ℂ) * α ^ i = 0 := by
      have h3 : ∑ i ∈ range (e + 1 + 1), (f.coeff i : ℂ) * α ^ i =
          ∑ i ∈ range (e + 1 + 1), f.coeff i • α ^ i := by
        simp [Algebra.smul_def]
      rw [h3, ← h]
    rw [← sum_mul, h2, zero_mul]
  have hpow_n : α ^ (e + 1) * β ^ e = α := by
    rw [pow_succ]
    calc α ^ e * α * β ^ e = α * (α * β) ^ e := by rw [mul_pow]; ring
      _ = α := by rw [hβ, one_pow, mul_one]
  have hpow_n1 : α ^ e * β ^ e = 1 := by
    rw [← mul_pow, hβ, one_pow]
  have hpow_i (i : ℕ) (hi : i < e) : α ^ i * β ^ e = β ^ (e - i) := by
    have h1 : β ^ e = β ^ i * β ^ (e - i) := by
      rw [← pow_add]
      congr 1
      omega
    calc α ^ i * β ^ e = α ^ i * (β ^ i * β ^ (e - i)) := by rw [h1]
      _ = (α * β) ^ i * β ^ (e - i) := by rw [mul_pow]; ring
      _ = β ^ (e - i) := by rw [hβ, one_pow, one_mul]
  have hpeel : ∑ i ∈ range (e + 1 + 1), (f.coeff i : ℂ) * α ^ i * β ^ e =
      (f.coeff (e + 1) : ℂ) * α + (f.coeff e : ℂ) +
        ∑ i ∈ range e, (f.coeff i : ℂ) * β ^ (e - i) := by
    rw [sum_range_succ, sum_range_succ]
    have h1 : (f.coeff (e + 1) : ℂ) * α ^ (e + 1) * β ^ e = (f.coeff (e + 1) : ℂ) * α := by
      rw [mul_assoc, hpow_n]
    have h2 : (f.coeff e : ℂ) * α ^ e * β ^ e = (f.coeff e : ℂ) := by
      rw [mul_assoc, hpow_n1, mul_one]
    have h3 : ∑ i ∈ range e, (f.coeff i : ℂ) * α ^ i * β ^ e =
        ∑ i ∈ range e, (f.coeff i : ℂ) * β ^ (e - i) := by
      apply sum_congr rfl; intro i hi
      rw [mul_assoc, hpow_i i (mem_range.mp hi)]
    rw [h1, h2, h3]; ring
  have heq : (f.coeff (e + 1) : ℂ) * α + (f.coeff e : ℂ) =
      -∑ i ∈ range e, (f.coeff i : ℂ) * β ^ (e - i) := by
    have h := hsum
    rw [hpeel] at h
    linear_combination h
  have hLre : ((f.coeff (e + 1) : ℂ) * α + (f.coeff e : ℂ)).re =
      (f.coeff (e + 1) : ℝ) * α.re + (f.coeff e : ℝ) := by
    simp [Complex.add_re, Complex.mul_re]
  have hLge : (9 : ℝ) ≤ ((f.coeff (e + 1) : ℂ) * α + (f.coeff e : ℂ)).re := by
    rw [hLre]
    have h1 : (1 : ℝ) ≤ (f.coeff (e + 1) : ℝ) := by exact_mod_cast hlead
    have h2 : (0 : ℝ) ≤ (f.coeff e : ℝ) := by exact_mod_cast (hdigit e).1
    nlinarith
  have hLnorm : (9 : ℝ) ≤ ‖(f.coeff (e + 1) : ℂ) * α + (f.coeff e : ℂ)‖ :=
    le_trans hLge (Complex.re_le_norm _)
  have hSnorm : ‖∑ i ∈ range e, (f.coeff i : ℂ) * β ^ (e - i)‖ ≤ 9 / 8 := by
    calc ‖∑ i ∈ range e, (f.coeff i : ℂ) * β ^ (e - i)‖
        ≤ ∑ i ∈ range e, ‖(f.coeff i : ℂ) * β ^ (e - i)‖ := norm_sum_le _ _
      _ = ∑ i ∈ range e, ‖(f.coeff i : ℂ)‖ * ‖β‖ ^ (e - i) := by
          apply sum_congr rfl; intro i _; rw [norm_mul, norm_pow]
      _ ≤ ∑ i ∈ range e, 9 * (1 / 9 : ℝ) ^ (e - i) := by
          apply sum_le_sum; intro i _
          have hci : ‖(f.coeff i : ℂ)‖ ≤ 9 := by
            rw [Complex.norm_intCast]
            have h1 : (0 : ℝ) ≤ (f.coeff i : ℝ) := by exact_mod_cast (hdigit i).1
            have h2 : (f.coeff i : ℝ) ≤ 9 := by exact_mod_cast (hdigit i).2
            rw [abs_le]
            exact ⟨by linarith, by linarith⟩
          have hb : ‖β‖ ^ (e - i) ≤ (1 / 9 : ℝ) ^ (e - i) := by
            gcongr
          exact mul_le_mul hci hb (pow_nonneg (norm_nonneg β) _) (by norm_num)
      _ = 9 * ∑ i ∈ range e, (1 / 9 : ℝ) ^ (e - i) := by rw [mul_sum]
      _ ≤ 9 * (1 / 8) := by
          gcongr
          have hreidx : ∑ i ∈ range e, (1 / 9 : ℝ) ^ (e - i) =
              ∑ j ∈ range e, (1 / 9 : ℝ) ^ (j + 1) := by
            have h := Finset.sum_range_reflect (fun j => (1 / 9 : ℝ) ^ (j + 1)) e
            rw [← h]
            apply sum_congr rfl; intro i hi
            have : i < e := mem_range.mp hi
            congr 1
            omega
          rw [hreidx]
          exact geom_bound e
      _ = 9 / 8 := by ring
  have hnormeq : ‖(f.coeff (e + 1) : ℂ) * α + (f.coeff e : ℂ)‖ =
      ‖∑ i ∈ range e, (f.coeff i : ℂ) * β ^ (e - i)‖ := by
    rw [heq, norm_neg]
  linarith

-- Any non-unit divisor of a digit-polynomial has |g(10)| > 1.
lemma factor_abs_eval_gt_one (f g : ℤ[X]) (hf0 : f ≠ 0)
    (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hgf : g ∣ f) (hg : ¬ IsUnit g) :
    1 < |((g.eval 10 : ℤ) : ℝ)| := by
  have hg0 : g ≠ 0 := by
    intro h
    rw [h, zero_dvd_iff] at hgf
    exact hf0 hgf
  have hinj : Function.Injective (algebraMap ℤ ℂ) := Int.cast_injective
  have hG0 : g.map (algebraMap ℤ ℂ) ≠ 0 := (Polynomial.map_ne_zero_iff hinj).mpr hg0
  have hsplit : (g.map (algebraMap ℤ ℂ)).Splits := IsAlgClosed.splits _
  have heval : (g.map (algebraMap ℤ ℂ)).eval (10 : ℂ) = ((g.eval 10 : ℤ) : ℂ) := by
    rw [Polynomial.eval_map, ← Polynomial.aeval_def]
    have h10 : (10 : ℂ) = algebraMap ℤ ℂ (10 : ℤ) := by norm_num
    rw [h10, Polynomial.aeval_algebraMap_apply_eq_algebraMap_eval]
    rfl
  have hnorm : ‖(g.map (algebraMap ℤ ℂ)).eval (10 : ℂ)‖ = |((g.eval 10 : ℤ) : ℝ)| := by
    rw [heval, Complex.norm_intCast]
  rcases Nat.eq_zero_or_pos g.natDegree with hdeg | hdeg
  · have hgC : g = C (g.coeff 0) := eq_C_of_natDegree_eq_zero hdeg
    have hcu : ¬ IsUnit (g.coeff 0) := by
      intro h
      apply hg
      rw [hgC]
      exact Polynomial.isUnit_C.mpr h
    have hc0 : g.coeff 0 ≠ 0 := by
      intro h
      apply hg0
      rw [hgC, h, C_0]
    have habs : 1 < |g.coeff 0| := by
      have h1 : |g.coeff 0| ≠ 1 := by
        intro h
        apply hcu
        rw [Int.isUnit_iff_abs_eq]
        exact h
      have h2 : 0 < |g.coeff 0| := abs_pos.mpr hc0
      omega
    have hev : g.eval 10 = g.coeff 0 := by rw [hgC]; simp
    rw [hev]
    exact_mod_cast habs
  · have hroots : (g.map (algebraMap ℤ ℂ)).roots ≠ 0 := by
      apply hsplit.roots_ne_zero
      rw [Polynomial.natDegree_map_eq_of_injective hinj]
      exact Nat.ne_of_gt hdeg
    have hprod : 1 < ‖((g.map (algebraMap ℤ ℂ)).roots.map ((10 : ℂ) - ·)).prod‖ := by
      apply multiset_norm_prod_gt_one
      · intro z hz
        obtain ⟨α, hα, rfl⟩ := Multiset.mem_map.mp hz
        rw [Polynomial.mem_roots hG0, Polynomial.IsRoot.def] at hα
        have hfroot : aeval α f = 0 := by
          obtain ⟨h, hh⟩ := hgf
          have h1 : aeval α g = 0 := by
            rw [Polynomial.aeval_def, Polynomial.eval₂_eq_eval_map]
            exact hα
          calc aeval α f = aeval α (g * h) := by rw [hh]
            _ = aeval α g * aeval α h := by rw [map_mul]
            _ = 0 := by rw [h1, zero_mul]
        have hre : α.re < 9 := root_re_lt_nine f hf0 hdigit α hfroot
        have h1 : (1 : ℝ) < ((10 : ℂ) - α).re := by
          have h2 : ((10 : ℂ) - α).re = 10 - α.re := by simp [Complex.sub_re]
          rw [h2]
          linarith
        exact lt_of_lt_of_le h1 (Complex.re_le_norm _)
      · intro h
        exact hroots (Multiset.map_eq_zero.mp h)
    have hlc : 1 ≤ ‖(g.map (algebraMap ℤ ℂ)).leadingCoeff‖ := by
      rw [Polynomial.leadingCoeff_map_of_injective hinj]
      show 1 ≤ ‖((g.leadingCoeff : ℤ) : ℂ)‖
      rw [Complex.norm_intCast]
      have hne : g.leadingCoeff ≠ 0 := Polynomial.leadingCoeff_ne_zero.mpr hg0
      have h1 : 1 ≤ |g.leadingCoeff| := by
        have h2 : 0 < |g.leadingCoeff| := abs_pos.mpr hne
        omega
      exact_mod_cast h1
    have hfinal : ‖(g.map (algebraMap ℤ ℂ)).eval (10 : ℂ)‖ =
        ‖(g.map (algebraMap ℤ ℂ)).leadingCoeff‖ *
          ‖((g.map (algebraMap ℤ ℂ)).roots.map ((10 : ℂ) - ·)).prod‖ := by
      rw [hsplit.eval_eq_prod_roots, norm_mul]
    rw [hnorm] at hfinal
    calc (1 : ℝ) < ‖((g.map (algebraMap ℤ ℂ)).roots.map ((10 : ℂ) - ·)).prod‖ := hprod
      _ ≤ ‖(g.map (algebraMap ℤ ℂ)).leadingCoeff‖ *
          ‖((g.map (algebraMap ℤ ℂ)).roots.map ((10 : ℂ) - ·)).prod‖ :=
        le_mul_of_one_le_left (norm_nonneg _) hlc
      _ = |((g.eval 10 : ℤ) : ℝ)| := hfinal.symm

open Polynomial in
theorem problem3 (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hp : Prime (f.eval 10)) : Irreducible f := by
  have hf0 : f ≠ 0 := by
    intro h
    rw [h, eval_zero] at hp
    exact hp.ne_zero rfl
  refine ⟨?_, ?_⟩
  · intro h
    obtain ⟨v, hv⟩ := h.exists_right_inv
    have h1 : f.eval 10 * v.eval 10 = 1 := by rw [← eval_mul, hv, eval_one]
    exact hp.not_isUnit (isUnit_iff_exists_inv.mpr ⟨_, h1⟩)
  · intro a b hab
    by_contra hcon
    push Not at hcon
    have ha : 1 < |((a.eval 10 : ℤ) : ℝ)| := factor_abs_eval_gt_one f a hf0 hdigit ⟨b, hab⟩ hcon.1
    have hb : 1 < |((b.eval 10 : ℤ) : ℝ)| :=
      factor_abs_eval_gt_one f b hf0 hdigit ⟨a, by rw [hab, mul_comm]⟩ hcon.2
    have hmul : f.eval 10 = a.eval 10 * b.eval 10 := by rw [hab, eval_mul]
    rcases hp.irreducible.isUnit_or_isUnit hmul with h | h
    · rw [Int.isUnit_iff_abs_eq] at h
      have h1 : |((a.eval 10 : ℤ) : ℝ)| = 1 := by rw [← Int.cast_abs, h]; norm_num
      linarith
    · rw [Int.isUnit_iff_abs_eq] at h
      have h1 : |((b.eval 10 : ℤ) : ℝ)| = 1 := by rw [← Int.cast_abs, h]; norm_num
      linarith

#print axioms problem3
