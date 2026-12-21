import Mathlib.Analysis.Calculus.ContDiff.Deriv
import Mathlib.Analysis.Calculus.Deriv.Pow
import Mathlib.Analysis.Calculus.Deriv.Mul
import Mathlib.Analysis.Calculus.LocalExtr.Basic
import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus
import Mathlib.MeasureTheory.Integral.IntervalIntegral.Basic
import Mathlib.Topology.Order.Compact

open Set Filter
open scoped Topology

lemma weighted_left_lt {q : ℝ → ℝ} {a c : ℝ} (hac : a < c)
    (hq : ContinuousOn q (Icc a c)) (hpos : ∃ x ∈ Ioo a c, q x ≠ 0) :
    (∫ x in a..c, (x - a) * |q x|) < (c - a) * ∫ x in a..c, |q x| := by
  obtain ⟨d, hd, hqd⟩ := hpos
  rw [← intervalIntegral.integral_const_mul]
  apply intervalIntegral.integral_lt_integral_of_continuousOn_of_le_of_exists_lt hac
    (f := fun x => (x - a) * |q x|) (g := fun x => (c - a) * |q x|)
  · exact (continuousOn_id.sub continuousOn_const).mul hq.abs
  · exact continuousOn_const.mul hq.abs
  · intro x hx
    have hxa : x - a ≤ c - a := by linarith [hx.2]
    exact mul_le_mul_of_nonneg_right hxa (abs_nonneg _)
  · refine ⟨d, ⟨hd.1.le, hd.2.le⟩, ?_⟩
    have hda : 0 < d - a := sub_pos.mpr hd.1
    have hdc : 0 < c - d := sub_pos.mpr hd.2
    have habs : 0 < |q d| := abs_pos.mpr hqd
    nlinarith [mul_pos habs hdc]

lemma weighted_right_lt {q : ℝ → ℝ} {c b : ℝ} (hcb : c < b)
    (hq : ContinuousOn q (Icc c b)) (hpos : ∃ x ∈ Ioo c b, q x ≠ 0) :
    (∫ x in c..b, (b - x) * |q x|) < (b - c) * ∫ x in c..b, |q x| := by
  obtain ⟨d, hd, hqd⟩ := hpos
  rw [← intervalIntegral.integral_const_mul]
  apply intervalIntegral.integral_lt_integral_of_continuousOn_of_le_of_exists_lt hcb
    (f := fun x => (b - x) * |q x|) (g := fun x => (b - c) * |q x|)
  · exact (continuousOn_const.sub continuousOn_id).mul hq.abs
  · exact continuousOn_const.mul hq.abs
  · intro x hx
    have hxb : b - x ≤ b - c := by linarith [hx.1]
    exact mul_le_mul_of_nonneg_right hxb (abs_nonneg _)
  · refine ⟨d, ⟨hd.1.le, hd.2.le⟩, ?_⟩
    have hcd : 0 < d - c := sub_pos.mpr hd.1
    have hdb : 0 < b - d := sub_pos.mpr hd.2
    have habs : 0 < |q d| := abs_pos.mpr hqd
    nlinarith [mul_pos habs hcd]

theorem problem1 (q u : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Set.Icc a b)) (hu : ContDiff ℝ 2 u)
    (hode : ∀ x ∈ Set.Ioo a b, deriv (deriv u) x + q x * u x = 0)
    (ha : u a = 0) (hb : u b = 0) (hne : ∃ x ∈ Set.Ioo a b, u x ≠ 0) :
    4 < (b - a) * ∫ x in a..b, |q x| := by
  have huc : Continuous u := hu.continuous
  have hduc : Continuous (deriv u) := hu.continuous_deriv (by norm_num)
  have hdduc : Continuous (deriv (deriv u)) := by
    exact (hu.deriv' (n := 1)).continuous_deriv (by norm_num)
  obtain ⟨c, hc, hmax⟩ := isCompact_Icc.exists_isMaxOn
    (s := Set.Icc a b) (f := fun x => u x ^ 2)
    ⟨a, Set.left_mem_Icc.mpr hab.le⟩ (huc.pow 2).continuousOn
  have hucne : u c ≠ 0 := by
    intro hcz
    obtain ⟨x, hx, hux⟩ := hne
    have h := hmax ⟨hx.1.le, hx.2.le⟩
    simp [hcz, hux] at h
  have hca : a < c := by
    rcases lt_or_eq_of_le hc.1 with h | h
    · exact h
    · exact False.elim (hucne (by simpa [h] using ha))
  have hcb : c < b := by
    rcases lt_or_eq_of_le hc.2 with h | h
    · exact h
    · exact False.elim (hucne (by simpa [h] using hb))
  have hderiv_u : deriv u c = 0 := by
    have hloc : IsLocalMax (fun x => u x ^ 2) c :=
      hmax.isLocalMax (Icc_mem_nhds hca hcb)
    have hd : HasDerivAt (fun x => u x ^ 2) (2 * u c * deriv u c) c := by
      simpa using (hu.differentiable (by norm_num) c).hasDerivAt.fun_pow 2
    have hz := IsLocalMax.hasDerivAt_eq_zero hloc hd
    have htwo : (2 : ℝ) * u c ≠ 0 := mul_ne_zero (by norm_num) hucne
    exact (mul_eq_zero.mp hz).resolve_left htwo
  let M : ℝ := |u c|
  have hM : 0 < M := abs_pos.mpr hucne
  have hbound : ∀ x ∈ Set.Icc a b, |u x| ≤ M := by
    intro x hx
    apply abs_le_of_sq_le_sq _ (abs_nonneg (u c))
    simpa [M, sq_abs] using hmax hx
  have hqac : ContinuousOn q (Set.Icc a c) :=
    hq.mono (fun x hx => ⟨hx.1, hx.2.trans hcb.le⟩)
  have hqcb : ContinuousOn q (Set.Icc c b) :=
    hq.mono (fun x hx => ⟨hca.le.trans hx.1, hx.2⟩)
  have hqabsab : ContinuousOn (fun x => |q x|) (Set.Icc a b) := hq.abs
  have hqabsac : ContinuousOn (fun x => |q x|) (Set.Icc a c) := hqac.abs
  have hqabscb : ContinuousOn (fun x => |q x|) (Set.Icc c b) := hqcb.abs
  have hIntac : IntervalIntegrable (fun x => |q x|) MeasureTheory.volume a c :=
    hqabsac.intervalIntegrable_of_Icc hca.le
  have hIntcb : IntervalIntegrable (fun x => |q x|) MeasureTheory.volume c b :=
    hqabscb.intervalIntegrable_of_Icc hcb.le
  have hIntLeft (f : ℝ → ℝ) (hf : ContinuousOn f (Set.Icc a c)) :
      IntervalIntegrable f MeasureTheory.volume a c := hf.intervalIntegrable_of_Icc hca.le
  have hIntRight (f : ℝ → ℝ) (hf : ContinuousOn f (Set.Icc c b)) :
      IntervalIntegrable f MeasureTheory.volume c b := hf.intervalIntegrable_of_Icc hcb.le
  let Q1 : ℝ := ∫ x in a..c, |q x|
  let Q2 : ℝ := ∫ x in c..b, |q x|
  have hleft : (∫ x in a..c, (x - a) * deriv (deriv u) x) = -u c := by
    have hd : ∀ x ∈ Set.Ioo a c,
        HasDerivAt (fun y => (y - a) * deriv u y - u y)
          ((x - a) * deriv (deriv u) x) x := by
      intro x hx
      have hxab : x ∈ Set.Ioo a b := ⟨hx.1, hx.2.trans hcb⟩
      have h₁ := (hasDerivAt_id x).sub_const a
      have h₂ := hu.differentiable_deriv_two.differentiableAt (x := x) |>.hasDerivAt
      have h₃ := (hu.differentiable (by norm_num) x).hasDerivAt
      have heq : deriv (deriv u) x = -(q x * u x) := by linarith [hode x hxab]
      convert (h₁.fun_mul h₂).fun_sub h₃ using 1
      · rfl
      · dsimp only [id_eq]
        rw [heq]
        ring
    have hcont : ContinuousOn (fun y => (y - a) * deriv u y - u y) (Set.Icc a c) :=
      (continuousOn_id.sub continuousOn_const).mul hduc.continuousOn |>.sub huc.continuousOn
    have hint : IntervalIntegrable (fun x => (x - a) * deriv (deriv u) x)
        MeasureTheory.volume a c :=
      ((continuousOn_id.sub continuousOn_const).mul hdduc.continuousOn).intervalIntegrable_of_Icc hca.le
    have hftc := intervalIntegral.integral_eq_sub_of_hasDerivAt_of_le hca.le hcont hd hint
    simpa [ha, hderiv_u] using hftc
  have hright : (∫ x in c..b, (b - x) * deriv (deriv u) x) = -u c := by
    have hd : ∀ x ∈ Set.Ioo c b,
        HasDerivAt (fun y => (b - y) * deriv u y + u y)
          ((b - x) * deriv (deriv u) x) x := by
      intro x hx
      have hxab : x ∈ Set.Ioo a b := ⟨hca.trans hx.1, hx.2⟩
      have h₁ := (hasDerivAt_id x).const_sub b
      have h₂ := hu.differentiable_deriv_two.differentiableAt (x := x) |>.hasDerivAt
      have h₃ := (hu.differentiable (by norm_num) x).hasDerivAt
      have heq : deriv (deriv u) x = -(q x * u x) := by linarith [hode x hxab]
      convert (h₁.fun_mul h₂).fun_add h₃ using 1
      · rfl
      · dsimp only [id_eq]
        rw [heq]
        ring
    have hcont : ContinuousOn (fun y => (b - y) * deriv u y + u y) (Set.Icc c b) :=
      (continuousOn_const.sub continuousOn_id).mul hduc.continuousOn |>.add huc.continuousOn
    have hint : IntervalIntegrable (fun x => (b - x) * deriv (deriv u) x)
        MeasureTheory.volume c b :=
      ((continuousOn_const.sub continuousOn_id).mul hdduc.continuousOn).intervalIntegrable_of_Icc hcb.le
    have hftc := intervalIntegral.integral_eq_sub_of_hasDerivAt_of_le hcb.le hcont hd hint
    simpa [hb, hderiv_u] using hftc
  have hnonleft : 1 ≤ (c - a) * Q1 := by
    have h₁ : M ≤ ∫ x in a..c, (x - a) * |q x| * |u x| := by
      calc
        M = |∫ x in a..c, (x - a) * deriv (deriv u) x| := by rw [hleft]; simp [M]
        _ ≤ ∫ x in a..c, |(x - a) * deriv (deriv u) x| :=
          intervalIntegral.abs_integral_le_integral_abs hca.le
        _ = ∫ x in a..c, (x - a) * |q x| * |u x| := by
          apply intervalIntegral.integral_congr_Ioo_of_le hca.le
          intro x hx
          have hxab : x ∈ Set.Ioo a b := ⟨hx.1, hx.2.trans hcb⟩
          have hxa : 0 ≤ x - a := sub_nonneg.mpr hx.1.le
          change |(x - a) * deriv (deriv u) x| = (x - a) * |q x| * |u x|
          have heq : deriv (deriv u) x = -(q x * u x) := by linarith [hode x hxab]
          rw [heq]
          simp only [abs_mul, abs_neg, abs_of_nonneg hxa]
          ring
    have h₂ : (∫ x in a..c, (x - a) * |q x| * |u x|) ≤
        M * ∫ x in a..c, (x - a) * |q x| := by
      rw [← intervalIntegral.integral_const_mul]
      apply intervalIntegral.integral_mono_on hca.le
      · exact hIntLeft _ (((continuousOn_id.sub continuousOn_const).mul hqabsac).mul
          huc.abs.continuousOn)
      · exact hIntLeft _ (continuousOn_const.mul
          ((continuousOn_id.sub continuousOn_const).mul hqabsac))
      · intro x hx
        have hxa : 0 ≤ x - a := sub_nonneg.mpr hx.1
        have hu_le : |u x| ≤ M := hbound x ⟨hx.1, hx.2.trans hcb.le⟩
        nlinarith [mul_nonneg (mul_nonneg hxa (abs_nonneg (q x))) (sub_nonneg.mpr hu_le)]
    have h₃ : (∫ x in a..c, (x - a) * |q x|) ≤ (c - a) * Q1 := by
      have hle : (∫ x in a..c, (x - a) * |q x|) ≤
          ∫ x in a..c, (c - a) * |q x| := by
        apply intervalIntegral.integral_mono_on hca.le
        · exact hIntLeft _ ((continuousOn_id.sub continuousOn_const).mul hqabsac)
        · exact hIntLeft _ (continuousOn_const.mul hqabsac)
        · intro x hx
          exact mul_le_mul_of_nonneg_right (by linarith [hx.2]) (abs_nonneg _)
      simpa [Q1, intervalIntegral.integral_const_mul] using hle
    have hMle : M ≤ M * ((c - a) * Q1) := by
      calc
        M ≤ ∫ x in a..c, (x - a) * |q x| * |u x| := h₁
        _ ≤ M * ∫ x in a..c, (x - a) * |q x| := h₂
        _ ≤ M * ((c - a) * Q1) := mul_le_mul_of_nonneg_left h₃ hM.le
    exact le_of_mul_le_mul_left (by simpa using hMle) hM
  have hnonright : 1 ≤ (b - c) * Q2 := by
    have h₁ : M ≤ ∫ x in c..b, (b - x) * |q x| * |u x| := by
      calc
        M = |∫ x in c..b, (b - x) * deriv (deriv u) x| := by rw [hright]; simp [M]
        _ ≤ ∫ x in c..b, |(b - x) * deriv (deriv u) x| :=
          intervalIntegral.abs_integral_le_integral_abs hcb.le
        _ = ∫ x in c..b, (b - x) * |q x| * |u x| := by
          apply intervalIntegral.integral_congr_Ioo_of_le hcb.le
          intro x hx
          have hxab : x ∈ Set.Ioo a b := ⟨hca.trans hx.1, hx.2⟩
          have hxb : 0 ≤ b - x := sub_nonneg.mpr hx.2.le
          change |(b - x) * deriv (deriv u) x| = (b - x) * |q x| * |u x|
          have heq : deriv (deriv u) x = -(q x * u x) := by linarith [hode x hxab]
          rw [heq]
          simp only [abs_mul, abs_neg, abs_of_nonneg hxb]
          ring
    have h₂ : (∫ x in c..b, (b - x) * |q x| * |u x|) ≤
        M * ∫ x in c..b, (b - x) * |q x| := by
      rw [← intervalIntegral.integral_const_mul]
      apply intervalIntegral.integral_mono_on hcb.le
      · exact hIntRight _ (((continuousOn_const.sub continuousOn_id).mul hqabscb).mul
          huc.abs.continuousOn)
      · exact hIntRight _ (continuousOn_const.mul
          ((continuousOn_const.sub continuousOn_id).mul hqabscb))
      · intro x hx
        have hxb : 0 ≤ b - x := sub_nonneg.mpr hx.2
        have hu_le : |u x| ≤ M := hbound x ⟨hca.le.trans hx.1, hx.2⟩
        nlinarith [mul_nonneg (mul_nonneg hxb (abs_nonneg (q x))) (sub_nonneg.mpr hu_le)]
    have h₃ : (∫ x in c..b, (b - x) * |q x|) ≤ (b - c) * Q2 := by
      have hle : (∫ x in c..b, (b - x) * |q x|) ≤
          ∫ x in c..b, (b - c) * |q x| := by
        apply intervalIntegral.integral_mono_on hcb.le
        · exact hIntRight _ ((continuousOn_const.sub continuousOn_id).mul hqabscb)
        · exact hIntRight _ (continuousOn_const.mul hqabscb)
        · intro x hx
          exact mul_le_mul_of_nonneg_right (by linarith [hx.1]) (abs_nonneg _)
      simpa [Q2, intervalIntegral.integral_const_mul] using hle
    have hMle : M ≤ M * ((b - c) * Q2) := by
      calc
        M ≤ ∫ x in c..b, (b - x) * |q x| * |u x| := h₁
        _ ≤ M * ∫ x in c..b, (b - x) * |q x| := h₂
        _ ≤ M * ((b - c) * Q2) := mul_le_mul_of_nonneg_left h₃ hM.le
    exact le_of_mul_le_mul_left (by simpa using hMle) hM
  have hQ1pos : 0 < Q1 := by
    have hl : 0 < c - a := sub_pos.mpr hca
    nlinarith [hnonleft]
  have hQ2pos : 0 < Q2 := by
    have hl : 0 < b - c := sub_pos.mpr hcb
    nlinarith [hnonright]
  have hposleft : ∃ x ∈ Set.Ioo a c, q x ≠ 0 := by
    by_contra h
    push_neg at h
    have hz : (∫ x in a..c, |q x|) = 0 := by
      calc
        (∫ x in a..c, |q x|) = ∫ _ in a..c, (0 : ℝ) := by
          apply intervalIntegral.integral_congr_Ioo_of_le hca.le
          intro x hx
          simp [h x hx]
        _ = 0 := intervalIntegral.integral_zero
    exact (ne_of_gt hQ1pos) hz
  have hposright : ∃ x ∈ Set.Ioo c b, q x ≠ 0 := by
    by_contra h
    push_neg at h
    have hz : (∫ x in c..b, |q x|) = 0 := by
      calc
        (∫ x in c..b, |q x|) = ∫ _ in c..b, (0 : ℝ) := by
          apply intervalIntegral.integral_congr_Ioo_of_le hcb.le
          intro x hx
          simp [h x hx]
        _ = 0 := intervalIntegral.integral_zero
    exact (ne_of_gt hQ2pos) hz
  have hstrictleft : 1 < (c - a) * Q1 := by
    have hw := weighted_left_lt hca hqac hposleft
    have hchain : M < M * ((c - a) * Q1) := by
      calc
        M ≤ ∫ x in a..c, (x - a) * |q x| * |u x| := by
          calc
            M = |∫ x in a..c, (x - a) * deriv (deriv u) x| := by rw [hleft]; simp [M]
            _ ≤ ∫ x in a..c, |(x - a) * deriv (deriv u) x| :=
              intervalIntegral.abs_integral_le_integral_abs hca.le
            _ = ∫ x in a..c, (x - a) * |q x| * |u x| := by
              apply intervalIntegral.integral_congr_Ioo_of_le hca.le
              intro x hx
              have hxab : x ∈ Set.Ioo a b := ⟨hx.1, hx.2.trans hcb⟩
              have hxa : 0 ≤ x - a := sub_nonneg.mpr hx.1.le
              change |(x - a) * deriv (deriv u) x| = (x - a) * |q x| * |u x|
              have heq : deriv (deriv u) x = -(q x * u x) := by linarith [hode x hxab]
              rw [heq]
              simp only [abs_mul, abs_neg, abs_of_nonneg hxa]
              ring
        _ ≤ M * ∫ x in a..c, (x - a) * |q x| := by
          rw [← intervalIntegral.integral_const_mul]
          apply intervalIntegral.integral_mono_on hca.le
          · exact hIntLeft _ (((continuousOn_id.sub continuousOn_const).mul hqabsac).mul
              huc.abs.continuousOn)
          · exact hIntLeft _ (continuousOn_const.mul
              ((continuousOn_id.sub continuousOn_const).mul hqabsac))
          · intro x hx
            have hxa : 0 ≤ x - a := sub_nonneg.mpr hx.1
            have hu_le : |u x| ≤ M := hbound x ⟨hx.1, hx.2.trans hcb.le⟩
            nlinarith [mul_nonneg (mul_nonneg hxa (abs_nonneg (q x))) (sub_nonneg.mpr hu_le)]
        _ < M * ((c - a) * Q1) := mul_lt_mul_of_pos_left hw hM
    exact lt_of_mul_lt_mul_left (by simpa using hchain) hM.le
  have hstrictright : 1 < (b - c) * Q2 := by
    have hw := weighted_right_lt hcb hqcb hposright
    have hchain : M < M * ((b - c) * Q2) := by
      calc
        M ≤ ∫ x in c..b, (b - x) * |q x| * |u x| := by
          calc
            M = |∫ x in c..b, (b - x) * deriv (deriv u) x| := by rw [hright]; simp [M]
            _ ≤ ∫ x in c..b, |(b - x) * deriv (deriv u) x| :=
              intervalIntegral.abs_integral_le_integral_abs hcb.le
            _ = ∫ x in c..b, (b - x) * |q x| * |u x| := by
              apply intervalIntegral.integral_congr_Ioo_of_le hcb.le
              intro x hx
              have hxab : x ∈ Set.Ioo a b := ⟨hca.trans hx.1, hx.2⟩
              have hxb : 0 ≤ b - x := sub_nonneg.mpr hx.2.le
              change |(b - x) * deriv (deriv u) x| = (b - x) * |q x| * |u x|
              have heq : deriv (deriv u) x = -(q x * u x) := by linarith [hode x hxab]
              rw [heq]
              simp only [abs_mul, abs_neg, abs_of_nonneg hxb]
              ring
        _ ≤ M * ∫ x in c..b, (b - x) * |q x| := by
          rw [← intervalIntegral.integral_const_mul]
          apply intervalIntegral.integral_mono_on hcb.le
          · exact hIntRight _ (((continuousOn_const.sub continuousOn_id).mul hqabscb).mul
              huc.abs.continuousOn)
          · exact hIntRight _ (continuousOn_const.mul
              ((continuousOn_const.sub continuousOn_id).mul hqabscb))
          · intro x hx
            have hxb : 0 ≤ b - x := sub_nonneg.mpr hx.2
            have hu_le : |u x| ≤ M := hbound x ⟨hca.le.trans hx.1, hx.2⟩
            nlinarith [mul_nonneg (mul_nonneg hxb (abs_nonneg (q x))) (sub_nonneg.mpr hu_le)]
        _ < M * ((b - c) * Q2) := mul_lt_mul_of_pos_left hw hM
    exact lt_of_mul_lt_mul_left (by simpa using hchain) hM.le
  have hQ : (∫ x in a..b, |q x|) = Q1 + Q2 := by
    exact (intervalIntegral.integral_add_adjacent_intervals hIntac hIntcb).symm
  have hdiv1 : 1 / (c - a) < Q1 := by
    rw [div_lt_iff₀ (sub_pos.mpr hca)]
    nlinarith [hstrictleft]
  have hdiv2 : 1 / (b - c) < Q2 := by
    rw [div_lt_iff₀ (sub_pos.mpr hcb)]
    nlinarith [hstrictright]
  have hharm : 4 / (b - a) ≤ 1 / (c - a) + 1 / (b - c) := by
    have hL : b - a = (c - a) + (b - c) := by ring
    rw [hL]
    have hp₁ : 0 < c - a := sub_pos.mpr hca
    have hp₂ : 0 < b - c := sub_pos.mpr hcb
    have hs := sq_nonneg ((c - a) - (b - c))
    have heq : (1 / (c - a) + 1 / (b - c)) =
        ((c - a) + (b - c)) / ((c - a) * (b - c)) := by
      field_simp <;> ring
    rw [heq, div_le_div_iff₀ (by positivity) (by positivity)]
    nlinarith [add_comm (c - a) (b - c)] <;> ring
  have hfinal : 4 / (b - a) < Q1 + Q2 :=
    lt_of_le_of_lt hharm (add_lt_add hdiv1 hdiv2)
  rw [hQ]
  have hposL : 0 < b - a := sub_pos.mpr hab
  have := (div_lt_iff₀ hposL).mp hfinal
  nlinarith

#print axioms problem1
