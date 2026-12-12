import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus
import Mathlib.Analysis.Calculus.LocalExtr.Basic
import Mathlib.Analysis.Calculus.ContDiff.Deriv
import Mathlib.Analysis.Calculus.Deriv.Mul

open intervalIntegral Set

private lemma side (u : ℝ → ℝ) (hu : ContDiff ℝ 2 u) {l r : ℝ} (hlr : l < r)
    (hne : 0 < |u r - u l|) (hz : deriv u l = 0 ∨ deriv u r = 0) :
    |u r - u l| < (r - l) * ∫ x in l..r, |deriv (deriv u) x| := by
  have h1 : ContDiff ℝ 1 (deriv u) := hu.deriv'
  have d := h1.continuous
  have e := h1.continuous_deriv_one
  let M := ∫ x in l..r, |deriv (deriv u) x|
  have bound {x y : ℝ} (hx : l ≤ x) (h : x ≤ y) (hy : y ≤ r) :
      |deriv u y - deriv u x| ≤ M := by
    rw [← integral_deriv_eq_sub (fun t _ => h1.differentiable (by decide) t)
      (e.intervalIntegrable x y)]
    exact (abs_integral_le_integral_abs h).trans (integral_mono_interval hx h hy
      (Filter.Eventually.of_forall fun _ => abs_nonneg _) (e.abs.intervalIntegrable l r))
  have B (x) (hx : x ∈ Icc l r) : |deriv u x| ≤ M := by
    rcases hz with h|h
    · simpa [h] using bound le_rfl hx.1 hx.2
    · simpa [h] using bound hx.1 hx.2 le_rfl
  have H : |u r - u l| ≤ ∫ x in l..r, |deriv u x| := by
    rw [← integral_deriv_eq_sub (fun t _ => hu.differentiable (by decide) t)
      (d.intervalIntegrable l r)]
    exact abs_integral_le_integral_abs hlr.le
  have mp : 0 < M := by
    have K := integral_mono_on (μ := MeasureTheory.volume) hlr.le (d.abs.intervalIntegrable l r)
      (intervalIntegrable_const (c := M)) B
    rw [integral_const, smul_eq_mul] at K
    exact pos_of_mul_pos_right (hne.trans_le (H.trans K)) (sub_nonneg.mpr hlr.le)
  apply H.trans_lt
  change _ < _ * M
  rw [← smul_eq_mul, ← integral_const]
  apply integral_lt_integral_of_continuousOn_of_le_of_exists_lt hlr d.abs.continuousOn
    continuousOn_const (fun x hx => B x (Ioc_subset_Icc_self hx))
  rcases hz with h|h
  · exact ⟨l, left_mem_Icc.mpr hlr.le, by simpa [h] using mp⟩
  · exact ⟨r, right_mem_Icc.mpr hlr.le, by simpa [h] using mp⟩

theorem problem1 (q u : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Set.Icc a b)) (hu : ContDiff ℝ 2 u)
    (hode : ∀ x ∈ Set.Ioo a b, deriv (deriv u) x + q x * u x = 0)
    (ha : u a = 0) (hb : u b = 0) (hne : ∃ x ∈ Set.Ioo a b, u x ≠ 0) :
    4 < (b - a) * ∫ x in a..b, |q x| := by
  obtain ⟨x,hx,hx'⟩ := hne
  obtain ⟨c,hc,hm⟩ := isCompact_Icc.exists_isMaxOn (nonempty_Icc.mpr hab.le)
    hu.continuous.abs.continuousOn
  have M (y) (hy : y ∈ Icc a b) : |u y| ≤ |u c| := hm hy
  have pos := (abs_pos.mpr hx').trans_le (M x (Ioo_subset_Icc_self hx))
  have ac := hc.1.lt_of_ne (by rintro rfl; simp [ha] at pos)
  have cb := hc.2.lt_of_ne (by rintro rfl; simp [hb] at pos)
  have maxsq : IsMaxOn (fun y => u y * u y) (Icc a b) c := by
    intro y hy
    change u y * u y ≤ u c * u c
    simpa [← sq] using pow_le_pow_left₀ (abs_nonneg _) (M y hy) 2
  have dz := (maxsq.isLocalMax (Icc_mem_nhds ac cb)).deriv_eq_zero
  have d := (hu.differentiable (by decide) c).hasDerivAt
  change deriv (u * u) c = 0 at dz
  rw [(d.mul d).deriv] at dz
  have zero : deriv u c = 0 := (mul_eq_zero.mp (show deriv u c * u c = 0 by
    linarith)).resolve_right (abs_pos.mp pos)
  let g := fun y => |deriv (deriv u) y|
  have cg : Continuous g := (show ContDiff ℝ 1 (deriv u) from hu.deriv').continuous_deriv_one.abs
  have L := side u hu ac (by simpa [ha] using pos) (.inr zero)
  have R := side u hu cb (by simpa [hb] using pos) (.inl zero)
  rw [ha, sub_zero] at L
  rw [hb, zero_sub, abs_neg] at R
  have ll := mul_lt_mul_of_pos_left L (sub_pos.mpr cb)
  have rr := mul_lt_mul_of_pos_left R (sub_pos.mpr ac)
  have H : (b-a)*|u c| < (c-a)*(b-c)*(∫ y in a..b, g y) := by
    rw [← integral_add_adjacent_intervals (cg.intervalIntegrable a c) (cg.intervalIntegrable c b)]
    unfold g
    linarith only [ll, rr]
  have K : (∫ y in a..b, g y) ≤ (∫ y in a..b, |q y|) * |u c| := by
    rw [← integral_mul_const]
    apply integral_mono_on_of_le_Ioo hab.le (cg.intervalIntegrable a b)
      ((hq.abs.mul continuousOn_const).intervalIntegrable_of_Icc hab.le)
    intro y hy
    unfold g
    rw [eq_neg_of_add_eq_zero_left (hode y hy), abs_neg, abs_mul]
    exact mul_le_mul_of_nonneg_left (M y (Ioo_subset_Icc_self hy)) (abs_nonneg _)
  have I := H.trans_le (mul_le_mul_of_nonneg_left K
    (mul_nonneg (sub_nonneg.mpr ac.le) (sub_nonneg.mpr cb.le)))
  have J : b-a < (c-a)*(b-c)*(∫ y in a..b, |q y|) :=
    lt_of_mul_lt_mul_right (by simpa only [mul_assoc] using I) pos.le
  have Q := pos_of_mul_pos_right ((sub_pos.mpr hab).trans J)
    (mul_nonneg (sub_nonneg.mpr ac.le) (sub_nonneg.mpr cb.le))
  apply lt_of_mul_lt_mul_left _ (sub_nonneg.mpr hab.le)
  linarith only [J, mul_nonneg (sq_nonneg ((c-a)-(b-c))) Q.le]

#print axioms problem1