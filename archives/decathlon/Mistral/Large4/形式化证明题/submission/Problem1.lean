import Mathlib.Analysis.Calculus.LocalExtr.Basic
import Mathlib.Analysis.Calculus.ContDiff.Deriv
import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus
import Mathlib.MeasureTheory.Integral.IntervalIntegral.Basic

open Set MeasureTheory intervalIntegral
open scoped Interval

theorem problem1 (q u : ℝ → ℝ) (a b : ℝ) (hab : a < b)
    (hq : ContinuousOn q (Set.Icc a b)) (hu : ContDiff ℝ 2 u)
    (hode : ∀ x ∈ Set.Ioo a b, deriv (deriv u) x + q x * u x = 0)
    (ha : u a = 0) (hb : u b = 0) (hne : ∃ x ∈ Set.Ioo a b, u x ≠ 0) :
    4 < (b - a) * ∫ x in a..b, |q x| := by
  have hu0 : Continuous u := hu.continuous
  have hdu : ContDiff ℝ 1 (deriv u) := hu.deriv'
  have hdu_cont : Continuous (deriv u) := hu.continuous_deriv (by norm_num)
  have hdd_cont : Continuous (deriv (deriv u)) := hdu.continuous_deriv (le_refl 1)
  have hudiff : ∀ x, DifferentiableAt ℝ u x :=
    fun x => hu.differentiable (by norm_num) |>.differentiableAt
  have hdu_diff : ∀ x, DifferentiableAt ℝ (deriv u) x :=
    fun x => hdu.differentiable (by norm_num) |>.differentiableAt
  have hq_abs_cont : ContinuousOn (fun x => |q x|) (Set.Icc a b) := hq.abs
  have hsub : ∀ c d, c ∈ Set.Icc a b → d ∈ Set.Icc a b → Set.uIcc c d ⊆ Set.Icc a b := by
    intro c d hc hd x hx
    rcases mem_uIcc.mp hx with ⟨h1, h2⟩ | ⟨h1, h2⟩
    · exact ⟨le_trans hc.1 h1, le_trans h2 hd.2⟩
    · exact ⟨le_trans hd.1 h1, le_trans h2 hc.2⟩
  have hint_qabs : ∀ c d, c ∈ Set.Icc a b → d ∈ Set.Icc a b →
      IntervalIntegrable (fun x => |q x|) volume c d :=
    fun c d hc hd => (hq_abs_cont.mono (hsub c d hc hd)).intervalIntegrable
  have hint_qu : ∀ c d, c ∈ Set.Icc a b → d ∈ Set.Icc a b →
      IntervalIntegrable (fun x => q x * u x) volume c d :=
    fun c d hc hd =>
      ((hq.mono (hsub c d hc hd)).mul (hu0.continuousOn.mono (hsub c d hc hd))).intervalIntegrable
  obtain ⟨x0, hx0mem, hx0max⟩ := isCompact_Icc.exists_isMaxOn (⟨a, le_refl a, hab.le⟩)
    (hu0.continuousOn.abs)
  have hx0lb : a ≤ x0 := hx0mem.1
  have hx0rb : x0 ≤ b := hx0mem.2
  have hM : ∀ y ∈ Set.Icc a b, |u y| ≤ |u x0| := hx0max
  obtain ⟨y0, hy0mem, hy0ne⟩ := hne
  have hMpos : 0 < |u x0| :=
    lt_of_lt_of_le (abs_pos.mpr hy0ne) (hM y0 (Set.Ioo_subset_Icc_self hy0mem))
  have hx0a : a < x0 := lt_of_le_of_ne hx0lb (Ne.symm (by intro h; rw [h, ha, abs_zero] at hMpos; exact lt_irrefl 0 hMpos))
  have hx0b : x0 < b := lt_of_le_of_ne hx0rb (by intro h; rw [h, hb, abs_zero] at hMpos; exact lt_irrefl 0 hMpos)
  have hderiv0 : deriv u x0 = 0 := by
    rcases lt_or_ge (u x0) 0 with hlt | hge
    · have hmin : IsMinOn u (Set.Icc a b) x0 := by
        intro y hy
        have h1 := hM y hy
        have h3 : u x0 = -|u x0| := by rw [abs_of_neg hlt]; ring
        rw [h3]; exact le_trans (neg_le_neg h1) (neg_abs_le (u y))
      exact (hmin.isLocalMin (Icc_mem_nhds hx0a hx0b)).deriv_eq_zero
    · have hmax : IsMaxOn u (Set.Icc a b) x0 := by
        intro y hy
        have h1 := hM y hy
        have h3 : u x0 = |u x0| := (abs_of_nonneg hge).symm
        rw [h3]; exact le_trans (le_abs_self (u y)) h1
      exact (hmax.isLocalMax (Icc_mem_nhds hx0a hx0b)).deriv_eq_zero
  -- ODE as ae statement on Ι c d for subintervals of [a,b]
  have hode_ae : ∀ c d, a ≤ c → c ≤ d → d ≤ b →
      ∀ᵐ s ∂(volume : Measure ℝ), s ∈ Ι c d → deriv (deriv u) s = -(q s * u s) := by
    intro c d hac hcd hdb
    have hbad : {s : ℝ | s ∈ Ι c d ∧ deriv (deriv u) s ≠ -(q s * u s)} ⊆ {b} := by
      intro s ⟨hs, hne'⟩
      rw [Set.uIoc_of_le hcd] at hs
      obtain ⟨h1, h2⟩ := mem_Ioc.mp hs
      by_contra hcon
      rw [Set.mem_singleton_iff] at hcon
      have hsb : s < b := by
        rcases lt_or_eq_of_le (le_trans h2 hdb) with h | h
        · exact h
        · exact absurd h hcon
      have hs' : s ∈ Set.Ioo a b := ⟨lt_of_le_of_lt hac h1, hsb⟩
      have := hode s hs'
      exact hne' (by linarith)
    have hmeas : volume {s : ℝ | s ∈ Ι c d ∧ deriv (deriv u) s ≠ -(q s * u s)} = 0 := by
      refine le_antisymm ?_ (by positivity)
      calc volume {s : ℝ | s ∈ Ι c d ∧ deriv (deriv u) s ≠ -(q s * u s)}
          ≤ volume ({b} : Set ℝ) := measure_mono hbad
        _ = 0 := by simp
    rw [MeasureTheory.ae_iff]
    have heqset : {s : ℝ | ¬(s ∈ Ι c d → deriv (deriv u) s = -(q s * u s))}
        = {s : ℝ | s ∈ Ι c d ∧ deriv (deriv u) s ≠ -(q s * u s)} := by
      ext s; simp only [Set.mem_ofPred_eq, not_imp]
    rw [heqset]; exact hmeas
  -- FTC on deriv u over [t, x0]: deriv u t = ∫ s in t..x0, (q s * u s)
  have hFTC2 : ∀ t ∈ Set.Icc a x0, deriv u t = ∫ s in t..x0, (q s * u s) := by
    intro t ht
    have h1 : ∫ s in t..x0, deriv (deriv u) s = deriv u x0 - deriv u t :=
      integral_deriv_eq_sub (fun x _ => hdu_diff x) (hdd_cont.intervalIntegrable _ _)
    rw [hderiv0, zero_sub] at h1
    have h2 : ∫ s in t..x0, deriv (deriv u) s = ∫ s in t..x0, (-(q s * u s)) :=
      intervalIntegral.integral_congr_ae (hode_ae t x0 ht.1 ht.2 hx0rb)
    rw [h2, intervalIntegral.integral_neg] at h1
    linarith

  -- integrability helpers
  have hint_absqu : ∀ c d, c ∈ Set.Icc a b → d ∈ Set.Icc a b →
      IntervalIntegrable (fun x => |q x| * |u x|) volume c d :=
    fun c d hc hd =>
      ((hq_abs_cont.mono (hsub c d hc hd)).mul (hu0.continuousOn.abs.mono (hsub c d hc hd))).intervalIntegrable
  have hint_qabsM : ∀ c d, c ∈ Set.Icc a b → d ∈ Set.Icc a b →
      IntervalIntegrable (fun x => |q x| * |u x0|) volume c d :=
    fun c d hc hd =>
      ((hq_abs_cont.mono (hsub c d hc hd)).mul continuousOn_const).intervalIntegrable
  -- primitive P t = ∫ s in a..t, |q s| is continuous on Icc a b
  have hPcont : ContinuousOn (fun t => ∫ s in a..t, |q s|) (Set.Icc a b) := by
    have h := continuousOn_primitive (hq_abs_cont.integrableOn_compact (μ := volume) isCompact_Icc)
    refine h.congr (fun t ht => intervalIntegral.integral_of_le ht.1)
  -- ψ t = ∫ s in t..x0, |q s| on Icc a x0; equals A - P t
  set A := ∫ s in a..x0, |q s| with hAdef
  have hψeq : ∀ t ∈ Set.Icc a x0,
      (∫ s in t..x0, |q s|) = A - (∫ s in a..t, |q s|) := by
    intro t ht
    have h := integral_add_adjacent_intervals
      (hint_qabs a t ⟨le_refl a, hab.le⟩ ⟨ht.1, le_trans ht.2 hx0rb⟩)
      (hint_qabs t x0 ⟨ht.1, le_trans ht.2 hx0rb⟩ ⟨hx0lb, hx0rb⟩)
    simp only [hAdef] at *
    linarith
  have hψcont : ContinuousOn (fun t => ∫ s in t..x0, |q s|) (Set.Icc a x0) := by
    have h1 : ContinuousOn (fun t => A - ∫ s in a..t, |q s|) (Set.Icc a x0) :=
      continuousOn_const.sub (hPcont.mono (Set.Icc_subset_Icc_right hx0rb))
    exact h1.congr (fun t ht => hψeq t ht)
  have hψle : ∀ t ∈ Set.Icc a x0, (∫ s in t..x0, |q s|) ≤ A := by
    intro t ht
    rw [hψeq t ht]
    have := intervalIntegral.integral_nonneg (μ := volume) ht.1 (fun u _ => abs_nonneg (q u))
    linarith
  have hψx0 : (∫ s in x0..x0, |q s|) = 0 := integral_same
  -- pointwise bound: |deriv u t| ≤ M * ψ t on Icc a x0
  have hboundL : ∀ t ∈ Set.Icc a x0, |deriv u t| ≤ |u x0| * (∫ s in t..x0, |q s|) := by
    intro t ht
    rw [hFTC2 t ht]
    have hle : t ≤ x0 := ht.2
    have hsub' : Set.Icc t x0 ⊆ Set.Icc a b := by
      intro s hs; exact ⟨le_trans ht.1 hs.1, le_trans hs.2 hx0rb⟩
    calc |∫ s in t..x0, (q s * u s)|
        ≤ ∫ s in t..x0, |q s * u s| := abs_integral_le_integral_abs hle
      _ = ∫ s in t..x0, (|q s| * |u s|) :=
          intervalIntegral.integral_congr (fun s _ => abs_mul (q s) (u s))
      _ ≤ ∫ s in t..x0, (|q s| * |u x0|) := by
          refine intervalIntegral.integral_mono_on hle
            (hint_absqu t x0 ⟨ht.1, le_trans ht.2 hx0rb⟩ ⟨hx0lb, hx0rb⟩)
            (hint_qabsM t x0 ⟨ht.1, le_trans ht.2 hx0rb⟩ ⟨hx0lb, hx0rb⟩) ?_
          intro s hs
          exact mul_le_mul_of_nonneg_left (hM s (hsub' hs)) (abs_nonneg (q s))
      _ = (∫ s in t..x0, |q s|) * |u x0| := intervalIntegral.integral_mul_const _ _
      _ = |u x0| * (∫ s in t..x0, |q s|) := mul_comm _ _
  -- FTC on u over [a, x0]
  have hFTC1 : ∫ t in a..x0, deriv u t = u x0 - u a :=
    integral_deriv_eq_sub (fun x _ => hudiff x) (hdu_cont.intervalIntegrable _ _)
  have hint_absdu : ∀ c d, IntervalIntegrable (fun t => |deriv u t|) volume c d :=
    fun c d => (hdu_cont.abs).intervalIntegrable c d
  have hint_Mpsi : ∀ c d, c ∈ Set.Icc a x0 → d ∈ Set.Icc a x0 →
      IntervalIntegrable (fun t => |u x0| * (∫ s in t..x0, |q s|)) volume c d := by
    intro c d hc hd
    have hsub' : Set.uIcc c d ⊆ Set.Icc a x0 := by
      intro x hx
      rcases mem_uIcc.mp hx with ⟨h1, h2⟩ | ⟨h1, h2⟩
      · exact ⟨le_trans hc.1 h1, le_trans h2 hd.2⟩
      · exact ⟨le_trans hd.1 h1, le_trans h2 hc.2⟩
    exact ((continuousOn_const.mul (hψcont.mono hsub'))).intervalIntegrable
  have hMle : |u x0| ≤ |u x0| * (∫ t in a..x0, (∫ s in t..x0, |q s|)) := by
    have h1 : |u x0| = |∫ t in a..x0, deriv u t| := by rw [hFTC1, ha, sub_zero]
    calc |u x0| = |∫ t in a..x0, deriv u t| := h1
      _ ≤ ∫ t in a..x0, |deriv u t| := abs_integral_le_integral_abs hx0lb
      _ ≤ ∫ t in a..x0, (|u x0| * (∫ s in t..x0, |q s|)) := by
          refine intervalIntegral.integral_mono_on hx0lb
            (hint_absdu a x0) (hint_Mpsi a x0 ⟨le_refl a, hx0lb⟩ ⟨hx0lb, le_refl x0⟩) ?_
          intro t ht
          exact hboundL t ⟨ht.1, ht.2⟩
      _ = |u x0| * (∫ t in a..x0, (∫ s in t..x0, |q s|)) :=
          intervalIntegral.integral_const_mul _ _
  have h1le : 1 ≤ ∫ t in a..x0, (∫ s in t..x0, |q s|) := by
    nlinarith [hMpos, hMle]
  have hint_psi : IntervalIntegrable (fun t => ∫ s in t..x0, |q s|) volume a x0 :=
    (Set.uIcc_of_le hx0lb ▸ hψcont).intervalIntegrable
  have hpsi_int_le : (∫ t in a..x0, (∫ s in t..x0, |q s|)) ≤ (x0 - a) * A := by
    calc (∫ t in a..x0, (∫ s in t..x0, |q s|))
        ≤ ∫ t in a..x0, A :=
          intervalIntegral.integral_mono_on hx0lb hint_psi
            ((continuousOn_const : ContinuousOn (fun _ => A) (Set.uIcc a x0)).intervalIntegrable) (fun t ht => hψle t ⟨ht.1, ht.2⟩)
      _ = (x0 - a) * A := by rw [intervalIntegral.integral_const]; simp [smul_eq_mul]
  have hApos : 0 < A := by
    have h12 : 1 ≤ (x0 - a) * A := le_trans h1le hpsi_int_le
    by_contra hcon
    push_neg at hcon
    nlinarith [sub_pos.mpr hx0a, h12, hcon]
  have hstrictL : (∫ t in a..x0, (∫ s in t..x0, |q s|)) < (x0 - a) * A := by
    have h := integral_lt_integral_of_continuousOn_of_le_of_exists_lt hx0a hψcont
      continuousOn_const
      (fun t ht => hψle t (Set.Ioc_subset_Icc_self ht))
      ⟨x0, ⟨hx0lb, le_refl x0⟩, by rw [hψx0]; exact hApos⟩
    rw [intervalIntegral.integral_const] at h
    simpa [smul_eq_mul] using h
  have hAL : 1 < (x0 - a) * A := lt_of_le_of_lt h1le hstrictL

  -- right side: φ t = ∫ s in x0..t, |q s| on Icc x0 b
  set B := ∫ s in x0..b, |q s| with hBdef
  have hFTC3 : ∀ t ∈ Set.Icc x0 b, deriv u t = -∫ s in x0..t, (q s * u s) := by
    intro t ht
    have h1 : ∫ s in x0..t, deriv (deriv u) s = deriv u t - deriv u x0 :=
      integral_deriv_eq_sub (fun x _ => hdu_diff x) (hdd_cont.intervalIntegrable _ _)
    rw [hderiv0, sub_zero] at h1
    have h2 : ∫ s in x0..t, deriv (deriv u) s = ∫ s in x0..t, (-(q s * u s)) :=
      intervalIntegral.integral_congr_ae (hode_ae x0 t hx0lb ht.1 ht.2)
    rw [h2, intervalIntegral.integral_neg] at h1
    linarith
  have hφeq : ∀ t ∈ Set.Icc x0 b, (∫ s in x0..t, |q s|) = (∫ s in a..t, |q s|) - A := by
    intro t ht
    have h := integral_add_adjacent_intervals
      (hint_qabs a x0 ⟨le_refl a, hab.le⟩ ⟨hx0lb, hx0rb⟩)
      (hint_qabs x0 t ⟨hx0lb, hx0rb⟩ ⟨le_trans hx0lb ht.1, ht.2⟩)
    simp only [hAdef] at *
    linarith
  have hφcont : ContinuousOn (fun t => ∫ s in x0..t, |q s|) (Set.Icc x0 b) := by
    have h1 : ContinuousOn (fun t => (∫ s in a..t, |q s|) - A) (Set.Icc x0 b) :=
      (hPcont.mono (Set.Icc_subset_Icc_left hx0lb)).sub continuousOn_const
    exact h1.congr (fun t ht => hφeq t ht)
  have hAB : A + B = ∫ s in a..b, |q s| := by
    have h := integral_add_adjacent_intervals
      (hint_qabs a x0 ⟨le_refl a, hab.le⟩ ⟨hx0lb, hx0rb⟩)
      (hint_qabs x0 b ⟨hx0lb, hx0rb⟩ ⟨hab.le, le_refl b⟩)
    simp only [hAdef, hBdef] at *
    linarith
  have hφle : ∀ t ∈ Set.Icc x0 b, (∫ s in x0..t, |q s|) ≤ B := by
    intro t ht
    rw [hφeq t ht]
    have h1 : (∫ s in a..t, |q s|) ≤ ∫ s in a..b, |q s| :=
      intervalIntegral.integral_mono_interval (c := a) (a := a) (b := t) (d := b)
        (le_refl a) (le_trans hx0lb ht.1) ht.2
        (by filter_upwards [] with s; exact abs_nonneg (q s))
        (hint_qabs a b ⟨le_refl a, hab.le⟩ ⟨hab.le, le_refl b⟩)
    have h2 : A + B = ∫ s in a..b, |q s| := hAB
    linarith
  have hφx0 : (∫ s in x0..x0, |q s|) = 0 := integral_same
  have hboundR : ∀ t ∈ Set.Icc x0 b, |deriv u t| ≤ |u x0| * (∫ s in x0..t, |q s|) := by
    intro t ht
    rw [hFTC3 t ht, abs_neg]
    have hle : x0 ≤ t := ht.1
    have hsub' : Set.Icc x0 t ⊆ Set.Icc a b := by
      intro s hs; exact ⟨le_trans hx0lb hs.1, le_trans hs.2 ht.2⟩
    calc |∫ s in x0..t, (q s * u s)|
        ≤ ∫ s in x0..t, |q s * u s| := abs_integral_le_integral_abs hle
      _ = ∫ s in x0..t, (|q s| * |u s|) :=
          intervalIntegral.integral_congr (fun s _ => abs_mul (q s) (u s))
      _ ≤ ∫ s in x0..t, (|q s| * |u x0|) := by
          refine intervalIntegral.integral_mono_on hle
            (hint_absqu x0 t ⟨hx0lb, hx0rb⟩ ⟨le_trans hx0lb ht.1, ht.2⟩)
            (hint_qabsM x0 t ⟨hx0lb, hx0rb⟩ ⟨le_trans hx0lb ht.1, ht.2⟩) ?_
          intro s hs
          exact mul_le_mul_of_nonneg_left (hM s (hsub' hs)) (abs_nonneg (q s))
      _ = (∫ s in x0..t, |q s|) * |u x0| := intervalIntegral.integral_mul_const _ _
      _ = |u x0| * (∫ s in x0..t, |q s|) := mul_comm _ _
  have hFTC4 : ∫ t in x0..b, deriv u t = u b - u x0 :=
    integral_deriv_eq_sub (fun x _ => hudiff x) (hdu_cont.intervalIntegrable _ _)
  have hint_Mphi : ∀ c d, c ∈ Set.Icc x0 b → d ∈ Set.Icc x0 b →
      IntervalIntegrable (fun t => |u x0| * (∫ s in x0..t, |q s|)) volume c d := by
    intro c d hc hd
    have hsub' : Set.uIcc c d ⊆ Set.Icc x0 b := by
      intro x hx
      rcases mem_uIcc.mp hx with ⟨h1, h2⟩ | ⟨h1, h2⟩
      · exact ⟨le_trans hc.1 h1, le_trans h2 hd.2⟩
      · exact ⟨le_trans hd.1 h1, le_trans h2 hc.2⟩
    exact ((continuousOn_const.mul (hφcont.mono hsub'))).intervalIntegrable
  have hint_phi : IntervalIntegrable (fun t => ∫ s in x0..t, |q s|) volume x0 b :=
    (Set.uIcc_of_le hx0rb ▸ hφcont).intervalIntegrable
  have hMleR : |u x0| ≤ |u x0| * (∫ t in x0..b, (∫ s in x0..t, |q s|)) := by
    have h1 : |u x0| = |∫ t in x0..b, deriv u t| := by rw [hFTC4, hb, zero_sub, abs_neg]
    calc |u x0| = |∫ t in x0..b, deriv u t| := h1
      _ ≤ ∫ t in x0..b, |deriv u t| := abs_integral_le_integral_abs hx0rb
      _ ≤ ∫ t in x0..b, (|u x0| * (∫ s in x0..t, |q s|)) := by
          refine intervalIntegral.integral_mono_on hx0rb
            (hint_absdu x0 b) (hint_Mphi x0 b ⟨le_refl x0, hx0rb⟩ ⟨hx0rb, le_refl b⟩) ?_
          intro t ht
          exact hboundR t ⟨ht.1, ht.2⟩
      _ = |u x0| * (∫ t in x0..b, (∫ s in x0..t, |q s|)) :=
          intervalIntegral.integral_const_mul _ _
  have h1leR : 1 ≤ ∫ t in x0..b, (∫ s in x0..t, |q s|) := by
    nlinarith [hMpos, hMleR]
  have hphi_int_le : (∫ t in x0..b, (∫ s in x0..t, |q s|)) ≤ (b - x0) * B := by
    calc (∫ t in x0..b, (∫ s in x0..t, |q s|))
        ≤ ∫ t in x0..b, B :=
          intervalIntegral.integral_mono_on hx0rb hint_phi
            ((continuousOn_const : ContinuousOn (fun _ => B) (Set.uIcc x0 b)).intervalIntegrable)
            (fun t ht => hφle t ⟨ht.1, ht.2⟩)
      _ = (b - x0) * B := by rw [intervalIntegral.integral_const]; simp [smul_eq_mul]
  have hBpos : 0 < B := by
    have h12 : 1 ≤ (b - x0) * B := le_trans h1leR hphi_int_le
    by_contra hcon
    push_neg at hcon
    nlinarith [sub_pos.mpr hx0b, h12, hcon]
  have hstrictR : (∫ t in x0..b, (∫ s in x0..t, |q s|)) < (b - x0) * B := by
    have h := integral_lt_integral_of_continuousOn_of_le_of_exists_lt hx0b hφcont
      continuousOn_const
      (fun t ht => hφle t (Set.Ioc_subset_Icc_self ht))
      ⟨x0, ⟨le_refl x0, hx0rb⟩, by rw [hφx0]; exact hBpos⟩
    rw [intervalIntegral.integral_const] at h
    simpa [smul_eq_mul] using h
  have hBR : 1 < (b - x0) * B := lt_of_le_of_lt h1leR hstrictR
  -- conclude
  have hAgr : 1 / (x0 - a) < A := (div_lt_iff₀ (sub_pos.mpr hx0a)).mpr (by rw [mul_comm]; exact hAL)
  have hBgr : 1 / (b - x0) < B := (div_lt_iff₀ (sub_pos.mpr hx0b)).mpr (by rw [mul_comm]; exact hBR)
  have hAMHM : 4 / (b - a) ≤ 1 / (x0 - a) + 1 / (b - x0) := by
    have h1 : 0 < x0 - a := sub_pos.mpr hx0a
    have h2 : 0 < b - x0 := sub_pos.mpr hx0b
    have h3 : 0 < b - a := sub_pos.mpr hab
    field_simp
    nlinarith [h1, h2, h3, sq_nonneg ((x0 - a) - (b - x0))]
  have hsum_gt : 4 / (b - a) < A + B := by
    calc 4 / (b - a) ≤ 1 / (x0 - a) + 1 / (b - x0) := hAMHM
      _ < A + B := add_lt_add hAgr hBgr
  have h4 : (b - a) * (4 / (b - a)) = 4 := by
    field_simp [ne_of_gt (sub_pos.mpr hab)]
  rw [← hAB]
  have h5 := mul_lt_mul_of_pos_left hsum_gt (sub_pos.mpr hab)
  rw [h4] at h5
  exact h5
