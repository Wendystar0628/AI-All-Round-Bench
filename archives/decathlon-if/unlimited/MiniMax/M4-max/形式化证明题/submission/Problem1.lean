import Mathlib.Analysis.Calculus.ContDiff.Basic
import Mathlib.Analysis.Calculus.Deriv.Mul
import Mathlib.Analysis.Calculus.Deriv.Add
import Mathlib.Analysis.Calculus.ContDiff.Deriv
import Mathlib.Analysis.Calculus.LocalExtr.Basic
import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus
import Mathlib.MeasureTheory.Measure.Lebesgue.Basic

open Set MeasureTheory

/-- Auxiliary lemma: if a nonnegative weight `w₁` has integral at least `1` against `g`, then the
constant weight `c - a` has integral strictly greater than `1`. -/
lemma strict_aux {a c : ℝ} (hac : a < c) (g w₁ w₂ : ℝ → ℝ) (hg : ContinuousOn g (Icc a c))
    (h0 : ∀ x ∈ Icc a c, 0 ≤ g x) (hw₁ : ContinuousOn w₁ (Icc a c)) (hw₂ : ContinuousOn w₂ (Icc a c))
    (hsum : ∀ x ∈ Icc a c, w₁ x + w₂ x = c - a) (hnn : ∀ x ∈ Icc a c, 0 ≤ w₂ x)
    (hne : ∀ᵐ x ∂volume, x ∈ Ioc a c → w₂ x ≠ 0) (h1 : 1 ≤ ∫ x in a..c, w₁ x * g x) :
    1 / (c - a) < ∫ x in a..c, g x := by
  by_contra hle
  have hle : ∫ x in a..c, g x ≤ 1 / (c - a) := not_lt.mp hle
  have hint1 : IntervalIntegrable (fun x => w₁ x * g x) volume a c := by
    apply ContinuousOn.intervalIntegrable
    rw [uIcc_of_le hac.le]
    exact hw₁.mul hg
  have hint2 : IntervalIntegrable (fun x => w₂ x * g x) volume a c := by
    apply ContinuousOn.intervalIntegrable
    rw [uIcc_of_le hac.le]
    exact hw₂.mul hg
  have hmul : (c - a) * ∫ x in a..c, g x ≤ 1 := by
    calc (c - a) * ∫ x in a..c, g x ≤ (c - a) * (1 / (c - a)) :=
          mul_le_mul_of_nonneg_left hle (sub_nonneg.mpr hac.le)
    _ = 1 := mul_one_div_cancel (sub_ne_zero.mpr hac.ne')
  have hkey : (c - a) * ∫ x in a..c, g x =
      (∫ x in a..c, w₁ x * g x) + (∫ x in a..c, w₂ x * g x) := by
    rw [← intervalIntegral.integral_const_mul, ← intervalIntegral.integral_add hint1 hint2]
    apply intervalIntegral.integral_congr
    intro x hx
    have hx' : x ∈ Icc a c := by rwa [uIcc_of_le hac.le] at hx
    have h := hsum x hx'
    calc (c - a) * g x = (w₁ x + w₂ x) * g x := by rw [h]
    _ = w₁ x * g x + w₂ x * g x := by ring
  have h2 : ∫ x in a..c, w₂ x * g x ≤ 0 := by linarith [hkey, hmul, h1]
  have h3 : 0 ≤ ∫ x in a..c, w₂ x * g x :=
    intervalIntegral.integral_nonneg hac.le
      (fun x hx => mul_nonneg (hnn x hx) (h0 x hx))
  have h4 : ∫ x in a..c, w₂ x * g x = 0 := le_antisymm h2 h3
  have hae : (fun x => w₂ x * g x) =ᵐ[volume.restrict (Ioc a c)] 0 := by
    refine (intervalIntegral.integral_eq_zero_iff_of_le_of_nonneg_ae hac.le ?_ hint2).mp h4
    exact ae_restrict_of_forall_mem measurableSet_Ioc
      (fun x hx => mul_nonneg (hnn x ⟨hx.1.le, hx.2⟩) (h0 x ⟨hx.1.le, hx.2⟩))
  have hae2 : ∀ᵐ x ∂volume, x ∈ Ioc a c → g x = 0 := by
    filter_upwards [ae_restrict_iff' measurableSet_Ioc |>.mp hae, hne] with x hx hxne hxmem
    rcases mul_eq_zero.mp (hx hxmem) with h | h
    · exact absurd h (hxne hxmem)
    · exact h
  have h5 : ∫ x in a..c, w₁ x * g x = 0 := by
    apply intervalIntegral.integral_zero_ae
    filter_upwards [hae2] with x hx hxmem
    rw [uIoc_of_le hac.le] at hxmem
    rw [hx hxmem, mul_zero]
  linarith

theorem problem1 (q u : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Set.Icc a b)) (hu : ContDiff ℝ 2 u)
    (hode : ∀ x ∈ Set.Ioo a b, deriv (deriv u) x + q x * u x = 0)
    (ha : u a = 0) (hb : u b = 0) (hne : ∃ x ∈ Set.Ioo a b, u x ≠ 0) :
    4 < (b - a) * ∫ x in a..b, |q x| := by
  obtain ⟨x₀, hx₀, hx₀ne⟩ := hne
  have hucont : Continuous u := hu.continuous
  have habs : Continuous |u| := continuous_abs.comp hucont
  obtain ⟨c, hc, hcmax⟩ :=
    isCompact_Icc.exists_isMaxOn ⟨a, left_mem_Icc.mpr hab.le⟩ habs.continuousOn
  have hcx₀ : |u x₀| ≤ |u c| := hcmax ⟨hx₀.1.le, hx₀.2.le⟩
  have hcpos : 0 < |u c| := lt_of_lt_of_le (abs_pos.mpr hx₀ne) hcx₀
  have hca : a < c := by
    rcases eq_or_lt_of_le hc.1 with h | h
    · exfalso; rw [← h, ha, abs_zero] at hcpos; exact lt_irrefl 0 hcpos
    · exact h
  have hcb : c < b := by
    rcases eq_or_lt_of_le hc.2 with h | h
    · exfalso; rw [h, hb, abs_zero] at hcpos; exact lt_irrefl 0 hcpos
    · exact h
  have hderiv_c : deriv u c = 0 := by
    rcases lt_trichotomy (u c) 0 with h | h | h
    · apply IsLocalMin.deriv_eq_zero
      filter_upwards [Ioo_mem_nhds hca hcb] with x hx
      have h1 : |u x| ≤ |u c| := hcmax ⟨hx.1.le, hx.2.le⟩
      have h2 : |u c| = -u c := abs_of_neg h
      linarith [neg_abs_le (u x)]
    · exact absurd h (abs_pos.mp hcpos)
    · apply IsLocalMax.deriv_eq_zero
      filter_upwards [Ioo_mem_nhds hca hcb] with x hx
      have h1 : |u x| ≤ |u c| := hcmax ⟨hx.1.le, hx.2.le⟩
      have h2 : |u c| = u c := abs_of_pos h
      linarith [le_abs_self (u x)]
  -- regularity of the derivatives
  have hdu : Differentiable ℝ (deriv u) := ContDiff.differentiable_deriv_two hu
  have hdd : Continuous (deriv (deriv u)) := by
    have h1 : ContDiff ℝ (1 + 1) u := hu
    exact (contDiff_succ_iff_deriv.mp h1).2.2.continuous_deriv_one
  have hqc : ContinuousOn q (Icc a c) := hq.mono (Icc_subset_Icc_right hcb.le)
  have hqcb : ContinuousOn q (Icc c b) := hq.mono (Icc_subset_Icc_left hca.le)
  have habs_qc : ContinuousOn (fun x => |q x|) (Icc a c) := continuous_abs.comp_continuousOn hqc
  have habs_qcb : ContinuousOn (fun x => |q x|) (Icc c b) := continuous_abs.comp_continuousOn hqcb
  -- left-hand identity
  have hG : ∀ x, HasDerivAt (fun x => (x - a) * deriv u x - u x)
      ((x - a) * deriv (deriv u) x) x := by
    intro x
    have h1 : HasDerivAt (fun x => x - a) 1 x := by
      have h := (hasDerivAt_id x).sub (hasDerivAt_const x a)
      rwa [sub_zero] at h
    have h2 : HasDerivAt (deriv u) (deriv (deriv u) x) x := (hdu x).hasDerivAt
    have h3 : HasDerivAt u (deriv u x) x :=
      ((ContDiff.differentiable hu (by norm_num)) x).hasDerivAt
    have h := (HasDerivAt.mul h1 h2).sub h3
    have h' : 1 * deriv u x + (x - a) * deriv (deriv u) x - deriv u x =
        (x - a) * deriv (deriv u) x := by ring
    rwa [h'] at h
  have hintG : IntervalIntegrable (fun x => (x - a) * deriv (deriv u) x) volume a c := by
    apply ContinuousOn.intervalIntegrable
    rw [uIcc_of_le hca.le]
    exact (continuousOn_id.sub continuousOn_const).mul hdd.continuousOn
  have hid : ∫ x in a..c, (x - a) * deriv (deriv u) x = -u c := by
    have h := intervalIntegral.integral_eq_sub_of_hasDerivAt
      (f := fun x => (x - a) * deriv u x - u x)
      (f' := fun x => (x - a) * deriv (deriv u) x) (fun x _ => hG x) hintG
    rw [h]
    simp [hderiv_c, ha]
  have hode' : ∀ x ∈ Ioo a b, deriv (deriv u) x = -(q x * u x) := fun x hx => by
    have := hode x hx
    linarith
  have hid2 : u c = ∫ x in a..c, (x - a) * (q x * u x) := by
    have hcongr : ∫ x in a..c, (x - a) * deriv (deriv u) x =
        -∫ x in a..c, (x - a) * (q x * u x) := by
      rw [← intervalIntegral.integral_neg]
      apply intervalIntegral.integral_congr_Ioo_of_le hca.le
      intro x hx
      have h := hode' x ⟨hx.1, hx.2.trans hcb⟩
      dsimp only
      rw [h]
      ring
    linarith [hid, hcongr]
  have hest : |u c| ≤ |u c| * ∫ x in a..c, (x - a) * |q x| := by
    have hint2 : IntervalIntegrable (fun x => (x - a) * |q x| * |u x|) volume a c := by
      apply ContinuousOn.intervalIntegrable
      rw [uIcc_of_le hca.le]
      exact ((continuousOn_id.sub continuousOn_const).mul habs_qc).mul habs.continuousOn
    have hint3 : IntervalIntegrable (fun x => (x - a) * |q x| * |u c|) volume a c := by
      apply ContinuousOn.intervalIntegrable
      rw [uIcc_of_le hca.le]
      exact ((continuousOn_id.sub continuousOn_const).mul habs_qc).mul continuousOn_const
    calc |u c| = |∫ x in a..c, (x - a) * (q x * u x)| := by rw [hid2]
    _ ≤ ∫ x in a..c, |(x - a) * (q x * u x)| := intervalIntegral.abs_integral_le_integral_abs hca.le
    _ = ∫ x in a..c, (x - a) * |q x| * |u x| := by
          apply intervalIntegral.integral_congr_Ioo_of_le hca.le
          intro x hx
          dsimp only
          rw [abs_mul, abs_mul, abs_of_nonneg (sub_nonneg.mpr hx.1.le)]
          ring
    _ ≤ ∫ x in a..c, (x - a) * |q x| * |u c| := by
          apply intervalIntegral.integral_mono_on hca.le hint2 hint3
          intro x hx
          exact mul_le_mul_of_nonneg_left (hcmax ⟨hx.1, hx.2.trans hcb.le⟩)
            (mul_nonneg (sub_nonneg.mpr hx.1) (abs_nonneg _))
    _ = |u c| * ∫ x in a..c, (x - a) * |q x| := by
          rw [← intervalIntegral.integral_const_mul]
          apply intervalIntegral.integral_congr_Ioo_of_le hca.le
          intro x _
          dsimp only
          ring
  have hL : 1 ≤ ∫ x in a..c, (x - a) * |q x| := by
    have : |u c| * 1 ≤ |u c| * ∫ x in a..c, (x - a) * |q x| := by linarith [hest]
    exact le_of_mul_le_mul_left this hcpos
  -- right-hand identity
  have hG' : ∀ x, HasDerivAt (fun x => (b - x) * deriv u x + u x)
      ((b - x) * deriv (deriv u) x) x := by
    intro x
    have h1 : HasDerivAt (fun x => b - x) (-1) x := by
      have h := (hasDerivAt_const x b).sub (hasDerivAt_id x)
      rwa [zero_sub] at h
    have h2 : HasDerivAt (deriv u) (deriv (deriv u) x) x := (hdu x).hasDerivAt
    have h3 : HasDerivAt u (deriv u x) x :=
      ((ContDiff.differentiable hu (by norm_num)) x).hasDerivAt
    have h := (HasDerivAt.mul h1 h2).add h3
    have h' : -1 * deriv u x + (b - x) * deriv (deriv u) x + deriv u x =
        (b - x) * deriv (deriv u) x := by ring
    rwa [h'] at h
  have hintG' : IntervalIntegrable (fun x => (b - x) * deriv (deriv u) x) volume c b := by
    apply ContinuousOn.intervalIntegrable
    rw [uIcc_of_le hcb.le]
    exact (continuousOn_const.sub continuousOn_id).mul hdd.continuousOn
  have hidR : ∫ x in c..b, (b - x) * deriv (deriv u) x = -u c := by
    have h := intervalIntegral.integral_eq_sub_of_hasDerivAt
      (f := fun x => (b - x) * deriv u x + u x)
      (f' := fun x => (b - x) * deriv (deriv u) x) (fun x _ => hG' x) hintG'
    rw [h]
    simp [hderiv_c, hb]
  have hid2R : u c = ∫ x in c..b, (b - x) * (q x * u x) := by
    have hcongr : ∫ x in c..b, (b - x) * deriv (deriv u) x =
        -∫ x in c..b, (b - x) * (q x * u x) := by
      rw [← intervalIntegral.integral_neg]
      apply intervalIntegral.integral_congr_Ioo_of_le hcb.le
      intro x hx
      have h := hode' x ⟨hca.trans hx.1, hx.2⟩
      dsimp only
      rw [h]
      ring
    linarith [hidR, hcongr]
  have hestR : |u c| ≤ |u c| * ∫ x in c..b, (b - x) * |q x| := by
    have hint2 : IntervalIntegrable (fun x => (b - x) * |q x| * |u x|) volume c b := by
      apply ContinuousOn.intervalIntegrable
      rw [uIcc_of_le hcb.le]
      exact ((continuousOn_const.sub continuousOn_id).mul habs_qcb).mul habs.continuousOn
    have hint3 : IntervalIntegrable (fun x => (b - x) * |q x| * |u c|) volume c b := by
      apply ContinuousOn.intervalIntegrable
      rw [uIcc_of_le hcb.le]
      exact ((continuousOn_const.sub continuousOn_id).mul habs_qcb).mul continuousOn_const
    calc |u c| = |∫ x in c..b, (b - x) * (q x * u x)| := by rw [hid2R]
    _ ≤ ∫ x in c..b, |(b - x) * (q x * u x)| := intervalIntegral.abs_integral_le_integral_abs hcb.le
    _ = ∫ x in c..b, (b - x) * |q x| * |u x| := by
          apply intervalIntegral.integral_congr_Ioo_of_le hcb.le
          intro x hx
          dsimp only
          rw [abs_mul, abs_mul, abs_of_nonneg (sub_nonneg.mpr hx.2.le)]
          ring
    _ ≤ ∫ x in c..b, (b - x) * |q x| * |u c| := by
          apply intervalIntegral.integral_mono_on hcb.le hint2 hint3
          intro x hx
          exact mul_le_mul_of_nonneg_left (hcmax ⟨hca.le.trans hx.1, hx.2⟩)
            (mul_nonneg (sub_nonneg.mpr hx.2) (abs_nonneg _))
    _ = |u c| * ∫ x in c..b, (b - x) * |q x| := by
          rw [← intervalIntegral.integral_const_mul]
          apply intervalIntegral.integral_congr_Ioo_of_le hcb.le
          intro x _
          dsimp only
          ring
  have hR : 1 ≤ ∫ x in c..b, (b - x) * |q x| := by
    have : |u c| * 1 ≤ |u c| * ∫ x in c..b, (b - x) * |q x| := by linarith [hestR]
    exact le_of_mul_le_mul_left this hcpos
  -- strict inequalities
  have hP : 1 / (c - a) < ∫ x in a..c, |q x| :=
    strict_aux hca (fun x => |q x|) (fun x => x - a) (fun x => c - x) habs_qc
      (fun _ _ => abs_nonneg _) (continuousOn_id.sub continuousOn_const)
      (continuousOn_const.sub continuousOn_id) (fun _ _ => by ring)
      (fun x hx => sub_nonneg.mpr hx.2)
      (by filter_upwards [Measure.ae_ne volume c] with x hx hxmem
          exact sub_ne_zero.mpr (Ne.symm hx)) hL
  have hQ : 1 / (b - c) < ∫ x in c..b, |q x| :=
    strict_aux hcb (fun x => |q x|) (fun x => b - x) (fun x => x - c) habs_qcb
      (fun _ _ => abs_nonneg _) (continuousOn_const.sub continuousOn_id)
      (continuousOn_id.sub continuousOn_const) (fun _ _ => by ring)
      (fun x hx => sub_nonneg.mpr hx.1)
      (by filter_upwards [Measure.ae_ne volume c] with x hx hxmem
          exact sub_ne_zero.mpr hx) hR
  -- combine
  have hintL : IntervalIntegrable (fun x => |q x|) volume a c := by
    apply ContinuousOn.intervalIntegrable; rw [uIcc_of_le hca.le]; exact habs_qc
  have hintR : IntervalIntegrable (fun x => |q x|) volume c b := by
    apply ContinuousOn.intervalIntegrable; rw [uIcc_of_le hcb.le]; exact habs_qcb
  have hsplit : ∫ x in a..b, |q x| = (∫ x in a..c, |q x|) + (∫ x in c..b, |q x|) :=
    (intervalIntegral.integral_add_adjacent_intervals hintL hintR).symm
  have hAM : 4 / (b - a) ≤ 1 / (c - a) + 1 / (b - c) := by
    have hpos : 0 < (c - a) * (b - c) * (b - a) :=
      mul_pos (mul_pos (sub_pos.mpr hca) (sub_pos.mpr hcb)) (sub_pos.mpr hab)
    have hkey : 1 / (c - a) + 1 / (b - c) - 4 / (b - a) =
        ((c - a) - (b - c)) ^ 2 / ((c - a) * (b - c) * (b - a)) := by
      field_simp
      ring
    have hnonneg : 0 ≤ ((c - a) - (b - c)) ^ 2 / ((c - a) * (b - c) * (b - a)) :=
      div_nonneg (sq_nonneg _) hpos.le
    linarith
  have hfin : 4 / (b - a) < ∫ x in a..b, |q x| := by linarith [hP, hQ, hAM, hsplit]
  have hposb : 0 < b - a := sub_pos.mpr hab
  have hfin2 : (b - a) * (4 / (b - a)) < (b - a) * ∫ x in a..b, |q x| :=
    mul_lt_mul_of_pos_left hfin hposb
  have h4 : (b - a) * (4 / (b - a)) = 4 := by field_simp
  linarith
