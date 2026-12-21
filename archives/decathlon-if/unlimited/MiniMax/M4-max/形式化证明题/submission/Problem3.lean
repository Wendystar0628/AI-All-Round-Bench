import Mathlib.Analysis.Complex.Polynomial.Basic
import Mathlib.Analysis.Complex.Norm
import Mathlib.Algebra.Polynomial.Splits
import Mathlib.Algebra.Polynomial.BigOperators
import Mathlib.Algebra.Ring.GeomSum

open Polynomial

lemma norm_intCast_coe {k : ℤ} (hk : 0 ≤ k) : ‖(k : ℂ)‖ = (k : ℝ) := by
  rw [Complex.norm_intCast, abs_of_nonneg (by exact_mod_cast hk)]

/-- A multiset of reals all at least `1` has product at least `1`. -/
lemma multiset_prod_ge_one {s : Multiset ℝ} (h : ∀ x ∈ s, 1 ≤ x) : 1 ≤ s.prod := by
  induction s using Multiset.induction_on with
  | empty => simp
  | cons a t ih =>
    have ha := h a (Multiset.mem_cons_self a t)
    have ht : 1 ≤ t.prod := ih (fun x hx => h x (Multiset.mem_cons_of_mem hx))
    rw [Multiset.prod_cons]
    nlinarith

/-- A nonempty multiset of reals all bigger than `1` has product bigger than `1`. -/
lemma multiset_prod_gt_one {s : Multiset ℝ} (hs : s ≠ 0) (h : ∀ x ∈ s, 1 < x) :
    1 < s.prod := by
  induction s using Multiset.induction_on with
  | empty => exact absurd rfl hs
  | cons a t ih =>
    have ha := h a (Multiset.mem_cons_self a t)
    have ht : 1 ≤ t.prod :=
      multiset_prod_ge_one (fun x hx => (h x (Multiset.mem_cons_of_mem hx)).le)
    rw [Multiset.prod_cons]
    nlinarith

/-- The norm of a product of a multiset of complex numbers. -/
lemma norm_multiset_prod_eq (s : Multiset ℂ) : ‖s.prod‖ = (s.map (fun x => ‖x‖)).prod := by
  induction s using Multiset.induction_on with
  | empty => simp
  | cons a t ih =>
    rw [Multiset.prod_cons, Multiset.map_cons, Multiset.prod_cons, norm_mul, ih]

/-- A polynomial with coefficients in `{0, …, 9}` has no zero inside the closed disc of radius `1`
centered at `10`. -/
lemma no_root_near_10 (f : ℤ[X]) (hd : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9) (hf : f ≠ 0)
    (hn : 1 ≤ f.natDegree) (z : ℂ) (hz : (f.map (Int.castRingHom ℂ)).eval z = 0) :
    1 < ‖z - 10‖ := by
  by_contra hle
  have hle : ‖z - 10‖ ≤ 1 := not_lt.mp hle
  have hz9 : 9 ≤ ‖z‖ := by
    have h1 : ‖(10 : ℂ)‖ ≤ ‖z‖ + ‖z - 10‖ := by
      calc ‖(10 : ℂ)‖ = ‖z - (z - 10)‖ := by congr 1; ring
      _ ≤ ‖z‖ + ‖z - 10‖ := norm_sub_le z (z - 10)
    have h10 : ‖(10 : ℂ)‖ = 10 := by simp
    linarith
  set n := f.natDegree
  set b : ℕ → ℂ := fun i => (f.coeff i : ℂ)
  have hbnorm : ∀ i, ‖b i‖ ≤ 9 := by
    intro i
    have h : ‖b i‖ = (f.coeff i : ℝ) := norm_intCast_coe (hd i).1
    have h2 : (f.coeff i : ℝ) ≤ 9 := by exact_mod_cast (hd i).2
    linarith
  set m := n - 1
  have hnm : n = m + 1 := by omega
  have hsum : ∑ i ∈ Finset.range (m + 2), b i * z ^ i = 0 := by
    have h1 : (f.map (Int.castRingHom ℂ)).eval z =
        ∑ i ∈ Finset.range (n + 1), (f.coeff i : ℂ) * z ^ i := by
      rw [Polynomial.eval_eq_sum_range,
        Polynomial.natDegree_map_of_leadingCoeff_ne_zero (Int.castRingHom ℂ)
          (by
            intro h0
            exact leadingCoeff_ne_zero.mpr hf (Int.cast_eq_zero.mp h0))]
      refine Finset.sum_congr rfl (fun i _ => ?_)
      rw [Polynomial.coeff_map]
      rfl
    rw [h1] at hz
    have h2 : n + 1 = m + 2 := by omega
    rwa [h2] at hz
  rw [Finset.sum_range_succ, Finset.sum_range_succ] at hsum
  have h2 : b (m + 1) * z ^ (m + 1) + b m * z ^ m = -∑ i ∈ Finset.range m, b i * z ^ i := by
    linear_combination hsum
  have h3 : ‖b (m + 1) * z ^ (m + 1) + b m * z ^ m‖ ≤ 9 * ∑ i ∈ Finset.range m, ‖z‖ ^ i := by
    rw [h2, norm_neg]
    calc ‖∑ i ∈ Finset.range m, b i * z ^ i‖
        ≤ ∑ i ∈ Finset.range m, ‖b i * z ^ i‖ := norm_sum_le _ _
    _ = ∑ i ∈ Finset.range m, ‖b i‖ * ‖z‖ ^ i := by simp only [norm_mul, norm_pow]
    _ ≤ ∑ i ∈ Finset.range m, 9 * ‖z‖ ^ i := by
          apply Finset.sum_le_sum
          intro i _
          exact mul_le_mul_of_nonneg_right (hbnorm i) (pow_nonneg (norm_nonneg z) i)
    _ = 9 * ∑ i ∈ Finset.range m, ‖z‖ ^ i := by rw [← Finset.mul_sum]
  have hgeom : ∑ i ∈ Finset.range m, ‖z‖ ^ i < ‖z‖ ^ m / (‖z‖ - 1) := by
    have hz1 : 1 < ‖z‖ := by linarith
    rw [lt_div_iff₀ (sub_pos.mpr hz1)]
    have hmul : (∑ i ∈ Finset.range m, ‖z‖ ^ i) * (‖z‖ - 1) = ‖z‖ ^ m - 1 :=
      geom_sum_mul ‖z‖ m
    linarith
  have h4 : ‖z‖ ^ m * ‖b (m + 1) * z + b m‖ < 9 * ‖z‖ ^ m / (‖z‖ - 1) := by
    have hfac : b (m + 1) * z ^ (m + 1) + b m * z ^ m = z ^ m * (b (m + 1) * z + b m) := by ring
    rw [hfac, norm_mul, norm_pow] at h3
    calc ‖z‖ ^ m * ‖b (m + 1) * z + b m‖ ≤ 9 * ∑ i ∈ Finset.range m, ‖z‖ ^ i := h3
    _ < 9 * (‖z‖ ^ m / (‖z‖ - 1)) := mul_lt_mul_of_pos_left hgeom (by norm_num)
    _ = 9 * ‖z‖ ^ m / (‖z‖ - 1) := by ring
  have h4' : ‖z‖ ^ m * ‖b (m + 1) * z + b m‖ < ‖z‖ ^ m * (9 / (‖z‖ - 1)) := by
    calc ‖z‖ ^ m * ‖b (m + 1) * z + b m‖ < 9 * ‖z‖ ^ m / (‖z‖ - 1) := h4
    _ = ‖z‖ ^ m * (9 / (‖z‖ - 1)) := by ring
  have h5 : ‖b (m + 1) * z + b m‖ < 9 / (‖z‖ - 1) :=
    lt_of_mul_lt_mul_left h4' (pow_nonneg (norm_nonneg z) m)
  have h6 : ‖b (m + 1) * z + b m‖ < 9 / 8 := by
    calc ‖b (m + 1) * z + b m‖ < 9 / (‖z‖ - 1) := h5
    _ ≤ 9 / 8 := div_le_div_of_nonneg_left (by norm_num) (by linarith) (by linarith)
  -- the leading coefficient must be `1`
  have hlead1 : f.coeff (m + 1) = 1 := by
    have h1 : ‖b (m + 1) * z‖ ≤ ‖b (m + 1) * z + b m‖ + ‖b m‖ := by
      calc ‖b (m + 1) * z‖ = ‖(b (m + 1) * z + b m) - b m‖ := by congr 1; ring
      _ ≤ ‖b (m + 1) * z + b m‖ + ‖b m‖ := norm_sub_le _ _
    rw [norm_mul] at h1
    have h2 : ‖b (m + 1)‖ * 9 < 81 / 8 := by
      calc ‖b (m + 1)‖ * 9 ≤ ‖b (m + 1)‖ * ‖z‖ :=
            mul_le_mul_of_nonneg_left hz9 (norm_nonneg _)
      _ ≤ ‖b (m + 1) * z + b m‖ + ‖b m‖ := h1
      _ < 9 / 8 + 9 := by linarith [hbnorm m]
      _ = 81 / 8 := by norm_num
    have h3 : ‖b (m + 1)‖ = (f.coeff (m + 1) : ℝ) := norm_intCast_coe (hd (m + 1)).1
    have h5 : f.coeff (m + 1) ≠ 0 := by
      have h6 : f.coeff n ≠ 0 := leadingCoeff_ne_zero.mpr hf
      rwa [hnm] at h6
    have h7 : (1 : ℝ) ≤ (f.coeff (m + 1) : ℝ) := by
      have h8 : (1 : ℤ) ≤ f.coeff (m + 1) := by
        have : (0 : ℤ) < f.coeff (m + 1) := lt_of_le_of_ne (hd (m + 1)).1 (Ne.symm h5)
        omega
      exact_mod_cast h8
    have h9 : (f.coeff (m + 1) : ℝ) < 2 := by linarith
    have h10 : f.coeff (m + 1) < 2 := by exact_mod_cast h9
    have h11 : 1 ≤ f.coeff (m + 1) := by exact_mod_cast h7
    omega
  have h7 : ‖z + b m‖ < 9 / 8 := by
    have hfac : b (m + 1) * z + b m = z + b m := by
      have hb1 : b (m + 1) = 1 := by
        show ((f.coeff (m + 1) : ℤ) : ℂ) = 1
        exact_mod_cast hlead1
      rw [hb1, one_mul]
    rwa [hfac] at h6
  have h8 : 8 ≤ f.coeff m := by
    have h1 : ‖z‖ ≤ ‖z + b m‖ + ‖b m‖ := by
      calc ‖z‖ = ‖(z + b m) - b m‖ := by congr 1; ring
      _ ≤ ‖z + b m‖ + ‖b m‖ := norm_sub_le _ _
    have h2 : ‖b m‖ = (f.coeff m : ℝ) := norm_intCast_coe (hd m).1
    have h3 : (f.coeff m : ℝ) > 63 / 8 := by linarith
    by_contra hlt
    have h4 : f.coeff m ≤ 7 := by omega
    have h5 : (f.coeff m : ℝ) ≤ 7 := by exact_mod_cast h4
    linarith
  -- the real part of `z` is very negative
  have hre1 : (z + b m).re ≤ ‖z + b m‖ := Complex.re_le_norm (z + b m)
  have hre2 : (b m).re = (f.coeff m : ℝ) := by simp [b]
  have hre3 : (z + b m).re = z.re + (b m).re := by simp
  have hzre : z.re < -55 / 8 := by
    have : (f.coeff m : ℝ) ≥ 8 := by exact_mod_cast h8
    linarith
  have hre4 : |(z - 10).re| ≤ ‖z - 10‖ := Complex.abs_re_le_norm (z - 10)
  have hre5 : (z - 10).re = z.re - 10 := by simp
  rw [hre5, abs_of_neg (by linarith : z.re - 10 < 0)] at hre4
  linarith

/-- If `g` is a nonconstant divisor of a digit polynomial and `|g.eval 10| = 1`, we get a
contradiction. -/
lemma divisor_contradiction (f g : ℤ[X]) (hd : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hf0 : f ≠ 0) (hdg : 1 ≤ g.natDegree) (hdiv : g ∣ f)
    (hg10 : ‖((g.eval 10 : ℤ) : ℂ)‖ = 1) : False := by
  obtain ⟨h, hgh⟩ := hdiv
  set φ : ℤ →+* ℂ := Int.castRingHom ℂ
  set Q : ℂ[X] := g.map φ
  set P : ℂ[X] := f.map φ
  have hg0 : g ≠ 0 := by
    intro h0
    rw [h0, natDegree_zero] at hdg
    omega
  have hP : P = Q * h.map φ := by rw [← Polynomial.map_mul, ← hgh]
  have hQdeg : 1 ≤ Q.natDegree := by
    rw [Polynomial.natDegree_map_of_leadingCoeff_ne_zero φ
      (by intro h0; exact leadingCoeff_ne_zero.mpr hg0 (Int.cast_eq_zero.mp h0))]
    exact hdg
  have hQ0 : Q ≠ 0 := by
    intro h0
    have : Q.natDegree = 0 := by rw [h0, natDegree_zero]
    omega
  have hQeval : Q.eval 10 = ((g.eval 10 : ℤ) : ℂ) := by simp [Q, Polynomial.eval_map]
  have hnormQ : ‖Q.eval 10‖ = 1 := by rwa [hQeval]
  have hsplit : Q.Splits := IsAlgClosed.splits Q
  have hprod : Q.eval 10 = Q.leadingCoeff * (Q.roots.map (fun a => 10 - a)).prod :=
    hsplit.eval_eq_prod_roots 10
  have hPdeg : 1 ≤ f.natDegree :=
    le_trans hdg (Polynomial.natDegree_le_of_dvd ⟨h, hgh⟩ hf0)
  have hroots : ∀ a ∈ Q.roots, 1 < ‖10 - a‖ := by
    intro a ha
    have haQ : Q.eval a = 0 := (Polynomial.mem_roots hQ0).mp ha
    have haP : P.eval a = 0 := by rw [hP, eval_mul, haQ, zero_mul]
    have hfar := no_root_near_10 f hd hf0 hPdeg a haP
    rw [norm_sub_rev]
    exact hfar
  have hne : Q.roots ≠ 0 := by
    intro hempty
    have hcard : Q.natDegree = Q.roots.card := hsplit.natDegree_eq_card_roots
    rw [hempty, Multiset.card_zero] at hcard
    omega
  have hgt : 1 < (Q.roots.map (fun a => ‖10 - a‖)).prod :=
    multiset_prod_gt_one (by intro h0; exact hne (Multiset.map_eq_zero.mp h0)) (by
      intro x hx
      obtain ⟨a, ha, rfl⟩ := Multiset.mem_map.mp hx
      exact hroots a ha)
  have hnormprod : ‖(Q.roots.map (fun a => 10 - a)).prod‖ =
      (Q.roots.map (fun a => ‖10 - a‖)).prod := by
    rw [norm_multiset_prod_eq, Multiset.map_map]
    rfl
  have hlead : 1 ≤ ‖Q.leadingCoeff‖ := by
    have h1 : Q.leadingCoeff = ((g.leadingCoeff : ℤ) : ℂ) := by
      rw [Polynomial.leadingCoeff_map_of_leadingCoeff_ne_zero φ
        (by intro h0; exact leadingCoeff_ne_zero.mpr hg0 (Int.cast_eq_zero.mp h0))]
      rfl
    rw [h1, Complex.norm_intCast]
    have h2 : (1 : ℤ) ≤ |g.leadingCoeff| := Int.one_le_abs (leadingCoeff_ne_zero.mpr hg0)
    have h3 : ((1 : ℤ) : ℝ) ≤ ((|g.leadingCoeff| : ℤ) : ℝ) := by exact_mod_cast h2
    rwa [Int.cast_abs, Int.cast_one] at h3
  have heq : 1 = ‖Q.leadingCoeff‖ * ‖(Q.roots.map (fun a => 10 - a)).prod‖ := by
    rw [← norm_mul, ← hprod, hnormQ]
  rw [hnormprod] at heq
  have : 1 < ‖Q.leadingCoeff‖ * (Q.roots.map (fun a => ‖10 - a‖)).prod :=
    lt_of_lt_of_le hgt (le_mul_of_one_le_left (by linarith) hlead)
  linarith

open Polynomial in
theorem problem3 (f : ℤ[X]) (hdigit : ∀ n, 0 ≤ f.coeff n ∧ f.coeff n ≤ 9)
    (hp : Prime (f.eval 10)) : Irreducible f := by
  have hf0 : f ≠ 0 := by
    intro h0
    rw [h0] at hp
    simp at hp
  refine ⟨?_, ?_⟩
  · intro hunit
    have : IsUnit (f.eval 10) := IsUnit.map (evalRingHom 10) hunit
    exact hp.not_isUnit this
  · intro g h hgh
    by_contra hbad
    have hgu : ¬IsUnit g := fun h => hbad (Or.inl h)
    have hhu : ¬IsUnit h := fun h => hbad (Or.inr h)
    have hev : f.eval 10 = g.eval 10 * h.eval 10 := by rw [hgh, eval_mul]
    have hor : IsUnit (g.eval 10) ∨ IsUnit (h.eval 10) :=
      hp.irreducible.isUnit_or_isUnit hev
    have key : ∀ k : ℤ[X], ¬IsUnit k → k ∣ f → ‖((k.eval 10 : ℤ) : ℂ)‖ = 1 → False := by
      intro k hku hkd hk10
      have hkdeg : 1 ≤ k.natDegree := by
        by_contra hlt
        have hk0 : k.natDegree = 0 := by omega
        have hkc : k = C (k.coeff 0) := eq_C_of_natDegree_eq_zero hk0
        have hevk : k.eval 10 = k.coeff 0 := by
          have h0 := congrArg (fun p => p.eval 10) hkc
          simpa using h0
        have hk1 : k.eval 10 = 1 ∨ k.eval 10 = -1 := by
          have h2 : |((k.eval 10 : ℤ) : ℝ)| = 1 := by
            rw [← Complex.norm_intCast]
            exact hk10
          rcases (abs_eq (by norm_num : (0 : ℝ) ≤ 1)).mp h2 with h3 | h3
          · left; exact_mod_cast h3
          · right; exact_mod_cast h3
        have hunit1 : IsUnit (k.coeff 0) := by
          rw [Int.isUnit_iff]
          rcases hk1 with h1 | h1
          · left; rw [← hevk]; exact h1
          · right; rw [← hevk]; exact h1
        have hunitk : IsUnit k := by rw [hkc, isUnit_C]; exact hunit1
        exact hku hunitk
      exact divisor_contradiction f k hdigit hf0 hkdeg hkd hk10
    rcases hor with hg1 | hh1
    · exact key g hgu ⟨h, hgh⟩ (by rcases Int.isUnit_iff.mp hg1 with h1 | h1 <;> simp [h1])
    · exact key h hhu ⟨g, by rw [mul_comm]; exact hgh⟩ (by rcases Int.isUnit_iff.mp hh1 with h1 | h1 <;> simp [h1])
