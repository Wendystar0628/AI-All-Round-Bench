import Mathlib.Analysis.Complex.Schwarz
import Mathlib.Analysis.Complex.AbsMax
import Mathlib.Analysis.Complex.LocallyUniformLimit
import Mathlib.Analysis.SpecialFunctions.Complex.Circle
import Mathlib.Analysis.SpecialFunctions.ExpDeriv
import Mathlib.MeasureTheory.Integral.IntervalIntegral.FundThmCalculus
import Mathlib.MeasureTheory.Integral.DominatedConvergence
import Mathlib.Topology.UniformSpace.Basic
import Mathlib.Tactic

open Complex Metric Filter Topology

private noncomputable def mobius (a z : ℂ) : ℂ :=
  (z - a) / (1 - starRingEnd ℂ a * z)

private lemma mobius_denom_ne_zero {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    1 - starRingEnd ℂ a * z ≠ 0 := by
  intro h
  have h1 : ‖starRingEnd ℂ a * z‖ = 1 := by
    have : starRingEnd ℂ a * z = 1 := (sub_eq_zero.mp h).symm
    rw [this, norm_one]
  rw [norm_mul, norm_conj] at h1
  nlinarith [norm_nonneg a, norm_nonneg z]

private lemma one_sub_norm_sq_mobius {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    1 - ‖mobius a z‖ ^ 2 =
      (1 - ‖a‖ ^ 2) * (1 - ‖z‖ ^ 2) / ‖1 - starRingEnd ℂ a * z‖ ^ 2 := by
  have hd : 1 - starRingEnd ℂ a * z ≠ 0 := mobius_denom_ne_zero ha hz
  have hdn : ‖1 - starRingEnd ℂ a * z‖ ^ 2 ≠ 0 := pow_ne_zero 2 (norm_ne_zero_iff.mpr hd)
  rw [mobius, norm_div, div_pow]
  have hnum : ‖1 - starRingEnd ℂ a * z‖ ^ 2 - ‖z - a‖ ^ 2 =
      (1 - ‖a‖ ^ 2) * (1 - ‖z‖ ^ 2) := by
    simp only [← normSq_eq_norm_sq, normSq_apply, sub_re, sub_im, one_re, one_im,
      mul_re, mul_im, conj_re, conj_im]
    ring
  rw [one_sub_div hdn, hnum]

private lemma mobius_mapsTo_ball {a : ℂ} (ha : ‖a‖ < 1) :
    Set.MapsTo (mobius a) (ball 0 1) (ball 0 1) := by
  intro z hz
  rw [mem_ball_zero_iff] at hz ⊢
  have hpos : 0 < 1 - ‖mobius a z‖ ^ 2 := by
    rw [one_sub_norm_sq_mobius ha hz]
    have hd : 0 < ‖1 - starRingEnd ℂ a * z‖ ^ 2 :=
      pow_pos (norm_pos_iff.mpr (mobius_denom_ne_zero ha hz)) 2
    exact div_pos (mul_pos (by nlinarith [norm_nonneg a]) (by nlinarith [norm_nonneg z])) hd
  nlinarith [norm_nonneg (mobius a z)]

private lemma mobius_comp_neg {a z : ℂ} (ha : ‖a‖ < 1) (hz : ‖z‖ < 1) :
    mobius (-a) (mobius a z) = z := by
  have h1 : 1 - starRingEnd ℂ a * z ≠ 0 := mobius_denom_ne_zero ha hz
  have h2 : 1 - starRingEnd ℂ (-a) * mobius a z ≠ 0 :=
    mobius_denom_ne_zero (by simpa using ha) (by simpa using mobius_mapsTo_ball ha (mem_ball_zero_iff.mpr hz))
  have h3 : (1 - starRingEnd ℂ a * a) ≠ 0 := by
    intro h
    have : ‖a‖ ^ 2 = 1 := by
      have hre := congr_arg Complex.re h
      simp [mul_re, conj_re, conj_im] at hre
      rw [← normSq_eq_norm_sq, normSq_apply]; linarith
    nlinarith [norm_nonneg a]
  have h2' : 1 + starRingEnd ℂ a * ((z - a) / (1 - starRingEnd ℂ a * z)) ≠ 0 := by
    simpa [mobius, map_neg] using h2
  rw [mobius, mobius]
  simp only [map_neg, neg_mul, sub_neg_eq_add]
  rw [div_eq_iff h2']
  have h1' : 1 - z * starRingEnd ℂ a ≠ 0 := by rwa [mul_comm]
  rw [show (z - a) / (1 - starRingEnd ℂ a * z) + a =
      (z - a + a * (1 - starRingEnd ℂ a * z)) / (1 - starRingEnd ℂ a * z) by field_simp [h1, h1']]
  rw [show 1 + starRingEnd ℂ a * ((z - a) / (1 - starRingEnd ℂ a * z)) =
      (1 - starRingEnd ℂ a * z + starRingEnd ℂ a * (z - a)) / (1 - starRingEnd ℂ a * z) by field_simp [h1, h1']]
  field_simp [h1, h1']
  ring

private lemma mobius_differentiableOn {a : ℂ} (ha : ‖a‖ < 1) :
    DifferentiableOn ℂ (mobius a) (ball 0 1) := by
  intro z hz
  refine DifferentiableAt.differentiableWithinAt ?_
  unfold mobius
  refine (differentiableAt_id.sub (differentiableAt_const a)).div ?_ ?_
  · exact (differentiableAt_const 1).sub ((differentiableAt_const _).mul differentiableAt_id)
  · exact mobius_denom_ne_zero ha (mem_ball_zero_iff.mp hz)

-- Schwarz-Pick inequality
private lemma schwarz_pick {g : ℂ → ℂ}
    (hg : DifferentiableOn ℂ g (ball 0 1))
    (hmap : Set.MapsTo g (ball 0 1) (ball 0 1))
    {a z : ℂ} (ha : a ∈ ball (0 : ℂ) 1) (hz : z ∈ ball (0 : ℂ) 1) :
    ‖mobius (g a) (g z)‖ ≤ ‖mobius a z‖ := by
  have ha' : ‖a‖ < 1 := mem_ball_zero_iff.mp ha
  have hga' : ‖g a‖ < 1 := mem_ball_zero_iff.mp (hmap ha)
  let h : ℂ → ℂ := fun u => mobius (g a) (g (mobius (-a) u))
  have hh_diff : DifferentiableOn ℂ h (ball 0 1) :=
    (mobius_differentiableOn hga').comp
      (hg.comp (mobius_differentiableOn (by simpa using ha')) (mobius_mapsTo_ball (by simpa using ha')))
      (fun u hu => hmap (mobius_mapsTo_ball (by simpa using ha') hu))
  have hh_map : Set.MapsTo h (ball 0 1) (ball 0 1) :=
    fun u hu => mobius_mapsTo_ball hga' (hmap (mobius_mapsTo_ball (by simpa using ha') hu))
  have hh0 : h 0 = 0 := by
    simp [h, mobius]
  have hsch := Complex.norm_le_norm_of_mapsTo_ball hh_diff (hh_map.mono_right ball_subset_closedBall)
    hh0 (mem_ball_zero_iff.mp (mobius_mapsTo_ball ha' hz))
  have hinv : mobius (-a) (mobius a z) = z := mobius_comp_neg ha' (mem_ball_zero_iff.mp hz)
  change ‖mobius (g a) (g (mobius (-a) (mobius a z)))‖ ≤ ‖mobius a z‖ at hsch
  rwa [hinv] at hsch

-- Winding number of a nonvanishing C¹ loop along a circle is an integer
private lemma winding_is_int {g dg : ℂ → ℂ} {ρ : ℝ}
    (hg : ∀ θ : ℝ, HasDerivAt (fun φ : ℝ => g (ρ * exp (φ * I)))
      (dg (ρ * exp (θ * I)) * (ρ * exp (θ * I) * I)) θ)
    (hne : ∀ θ : ℝ, g (ρ * exp (θ * I)) ≠ 0)
    (hdg_cont : Continuous (fun θ : ℝ => dg (ρ * exp (θ * I)))) :
    ∃ n : ℤ, (2 * Real.pi * I)⁻¹ *
      ∫ θ in (0 : ℝ)..(2 * Real.pi),
        (dg (ρ * exp (θ * I)) / g (ρ * exp (θ * I))) * (ρ * exp (θ * I) * I) = (n : ℂ) := by
  let q : ℝ → ℂ := fun θ =>
    (dg (ρ * exp (θ * I)) / g (ρ * exp (θ * I))) * (ρ * exp (θ * I) * I)
  have hg_cont : Continuous (fun θ : ℝ => g (ρ * exp (θ * I))) :=
    continuous_iff_continuousAt.mpr fun θ => (hg θ).continuousAt
  have hq_cont : Continuous q :=
    (hdg_cont.div hg_cont hne).mul ((continuous_const.mul (Complex.continuous_exp.comp
      (Complex.continuous_ofReal.mul continuous_const))).mul continuous_const)
  let G : ℝ → ℂ := fun θ => ∫ φ in (0 : ℝ)..θ, q φ
  have hG_deriv : ∀ θ : ℝ, HasDerivAt G (q θ) θ := fun θ =>
    intervalIntegral.integral_hasDerivAt_right (hq_cont.intervalIntegrable 0 θ)
      (hq_cont.stronglyMeasurableAtFilter _ _) hq_cont.continuousAt
  let H : ℝ → ℂ := fun θ => g (ρ * exp (θ * I)) * exp (-G θ)
  have hH_deriv : ∀ θ : ℝ, HasDerivAt H 0 θ := by
    intro θ
    have h1 := hg θ
    have h2 := (hG_deriv θ).neg.cexp
    convert h1.mul h2 using 1
    dsimp [q]
    have hne' := hne θ
    field_simp [hne']
    ring
  have hH_const : H (2 * Real.pi) = H 0 := by
    have h := is_const_of_deriv_eq_zero (fun θ => (hH_deriv θ).differentiableAt)
      (fun θ => (hH_deriv θ).deriv) (2 * Real.pi) 0
    exact h
  have hG0 : G 0 = 0 := intervalIntegral.integral_same
  have hgeq : g (ρ * exp ((2 * Real.pi : ℝ) * I)) = g (ρ * exp ((0 : ℝ) * I)) := by
    simp
  have hexp_neg : exp (-G (2 * Real.pi)) = 1 := by
    have h1 : g (ρ * exp ((0 : ℝ) * I)) * exp (-G (2 * Real.pi)) = g (ρ * exp ((0 : ℝ) * I)) * 1 := by
      simpa [H, hG0, hgeq] using hH_const
    exact mul_left_cancel₀ (hne 0) h1
  have hexp : exp (G (2 * Real.pi)) = 1 := by
    have := congr_arg (fun z : ℂ => z⁻¹) hexp_neg
    simpa [Complex.exp_neg] using this
  obtain ⟨n, hn⟩ := Complex.exp_eq_one_iff.mp hexp
  refine ⟨n, ?_⟩
  have h2piI : (2 * (Real.pi : ℂ) * I) ≠ 0 :=
    mul_ne_zero (mul_ne_zero two_ne_zero (Complex.ofReal_ne_zero.mpr Real.pi_ne_zero)) I_ne_zero
  change (2 * (Real.pi : ℂ) * I)⁻¹ * G (2 * Real.pi) = (n : ℂ)
  rw [hn]
  field_simp [h2piI]

private lemma int_valued_const {W : ℝ → ℂ} (hW_cont : ContinuousOn W (Set.Icc 0 1))
    (hW_int : ∀ t ∈ Set.Icc (0 : ℝ) 1, ∃ n : ℤ, W t = (n : ℂ)) : W 1 = W 0 := by
  have hre_cont : ContinuousOn (fun t => (W t).re) (Set.Icc 0 1) :=
    Complex.continuous_re.continuousOn.comp hW_cont (fun _ _ => Set.mem_univ _)
  obtain ⟨n0, hn0⟩ := hW_int 0 ⟨le_rfl, zero_le_one⟩
  obtain ⟨n1, hn1⟩ := hW_int 1 ⟨zero_le_one, le_rfl⟩
  have h0r : (W 0).re = (n0 : ℝ) := by rw [hn0]; simp
  have h1r : (W 1).re = (n1 : ℝ) := by rw [hn1]; simp
  have hne : n0 = n1 := by
    by_contra h
    rcases lt_or_gt_of_ne h with hlt | hlt
    · have hmid : ((n0 : ℝ) + 1 / 2) ∈ Set.Icc (W 0).re (W 1).re := by
        rw [h0r, h1r]
        constructor <;> linarith [show (n0 : ℝ) + 1 ≤ (n1 : ℝ) by exact_mod_cast hlt]
      obtain ⟨c, hc, hce⟩ := intermediate_value_Icc zero_le_one hre_cont hmid
      obtain ⟨nc, hnc⟩ := hW_int c hc
      have hcr : (W c).re = (nc : ℝ) := by rw [hnc]; simp
      dsimp only at hce
      rw [hcr] at hce
      have : (2 : ℤ) * nc = 2 * n0 + 1 := by exact_mod_cast (by linarith : 2 * (nc : ℝ) = 2 * (n0 : ℝ) + 1)
      omega
    · have hmid : ((n1 : ℝ) + 1 / 2) ∈ Set.Icc (W 1).re (W 0).re := by
        rw [h0r, h1r]
        constructor <;> linarith [show (n1 : ℝ) + 1 ≤ (n0 : ℝ) by exact_mod_cast hlt]
      obtain ⟨c, hc, hce⟩ := intermediate_value_Icc' zero_le_one hre_cont hmid
      obtain ⟨nc, hnc⟩ := hW_int c hc
      have hcr : (W c).re = (nc : ℝ) := by rw [hnc]; simp
      dsimp only at hce
      rw [hcr] at hce
      have : (2 : ℤ) * nc = 2 * n1 + 1 := by exact_mod_cast (by linarith : 2 * (nc : ℝ) = 2 * (n1 : ℝ) + 1)
      omega
  rw [hn0, hn1, hne]

private lemma cont_param_integral {Φ : ℝ × ℝ → ℂ} {b : ℝ} (hb : 0 < b)
    (hΦ_cont : ContinuousOn Φ (Set.Icc 0 1 ×ˢ Set.Icc 0 b)) :
    ContinuousOn (fun t : ℝ => ∫ θ in (0 : ℝ)..b, Φ (t, θ)) (Set.Icc 0 1) := by
  have hΦ_uc : UniformContinuousOn Φ (Set.Icc 0 1 ×ˢ Set.Icc 0 b) :=
    (isCompact_Icc.prod isCompact_Icc).uniformContinuousOn_of_continuous hΦ_cont
  have hΦ_int : ∀ s ∈ Set.Icc (0 : ℝ) 1,
      IntervalIntegrable (fun θ : ℝ => Φ (s, θ)) MeasureTheory.volume 0 b := fun s hs =>
    (hΦ_cont.comp (continuous_const.prodMk continuous_id).continuousOn fun θ hθ => ⟨hs, hθ⟩).intervalIntegrable_of_Icc hb.le
  intro t ht
  rw [Metric.continuousWithinAt_iff]
  intro ε hε
  obtain ⟨δ, hδ, hball⟩ := Metric.uniformContinuousOn_iff.mp hΦ_uc (ε / (2 * b)) (by positivity)
  refine ⟨δ, hδ, fun s hs hst => ?_⟩
  rw [dist_eq_norm, ← intervalIntegral.integral_sub (hΦ_int s hs) (hΦ_int t ht)]
  have hle : ‖∫ θ in (0 : ℝ)..b, (Φ (s, θ) - Φ (t, θ))‖ ≤ (ε / (2 * b)) * b := by
    have h := intervalIntegral.norm_integral_le_of_norm_le_const (f := fun θ => Φ (s, θ) - Φ (t, θ))
      (a := 0) (b := b) (C := ε / (2 * b)) fun θ hθ => by
        rw [Set.uIoc_of_le hb.le] at hθ
        have hθK : θ ∈ Set.Icc 0 b := ⟨hθ.1.le, hθ.2⟩
        have hlt := hball (s, θ) ⟨hs, hθK⟩ (t, θ) ⟨ht, hθK⟩ (by simpa [Prod.dist_eq] using hst)
        rw [dist_eq_norm] at hlt
        exact hlt.le
    simpa [abs_of_pos hb] using h
  have hval : (ε / (2 * b)) * b = ε / 2 := by field_simp [hb.ne']
  linarith

-- Continuity of winding number along a 1-parameter family
private lemma winding_integrand_cont {F dF : ℝ → ℂ → ℂ} {ρ : ℝ → ℝ}
    (hρ_cont : Continuous ρ)
    (hF_cont : ContinuousOn (fun p : ℝ × ℝ => F p.1 (ρ p.1 * exp (p.2 * I)))
      (Set.Icc 0 1 ×ˢ Set.Icc 0 (2 * Real.pi)))
    (hdF_cont : ContinuousOn (fun p : ℝ × ℝ => dF p.1 (ρ p.1 * exp (p.2 * I)))
      (Set.Icc 0 1 ×ˢ Set.Icc 0 (2 * Real.pi)))
    (hF_ne : ∀ t ∈ Set.Icc (0 : ℝ) 1, ∀ θ : ℝ, F t (ρ t * exp (θ * I)) ≠ 0) :
    ContinuousOn (fun p : ℝ × ℝ =>
      (dF p.1 (ρ p.1 * exp (p.2 * I)) / F p.1 (ρ p.1 * exp (p.2 * I))) *
        (ρ p.1 * exp (p.2 * I) * I)) (Set.Icc 0 1 ×ˢ Set.Icc 0 (2 * Real.pi)) := by
  refine (hdF_cont.div hF_cont fun p hp => hF_ne p.1 hp.1 p.2).mul ?_
  refine ((Complex.continuous_ofReal.comp (hρ_cont.comp continuous_fst)).mul ?_).mul continuous_const |>.continuousOn
  exact Complex.continuous_exp.comp ((Complex.continuous_ofReal.comp continuous_snd).mul continuous_const)

private lemma winding_eq_of_int_family {Φ : ℝ × ℝ → ℂ}
    (hΦ_cont : ContinuousOn Φ (Set.Icc 0 1 ×ˢ Set.Icc 0 (2 * Real.pi)))
    (hW_int : ∀ t ∈ Set.Icc (0 : ℝ) 1, ∃ n : ℤ,
      (2 * (Real.pi : ℂ) * I)⁻¹ * ∫ θ in (0 : ℝ)..(2 * Real.pi), Φ (t, θ) = (n : ℂ)) :
    ∫ θ in (0 : ℝ)..(2 * Real.pi), Φ (1, θ) = ∫ θ in (0 : ℝ)..(2 * Real.pi), Φ (0, θ) := by
  have h2pi_pos : 0 < 2 * Real.pi := by positivity
  have hW_cont : ContinuousOn (fun t : ℝ => (2 * (Real.pi : ℂ) * I)⁻¹ * ∫ θ in (0 : ℝ)..(2 * Real.pi), Φ (t, θ)) (Set.Icc 0 1) :=
    continuousOn_const.mul (cont_param_integral (Φ := Φ) h2pi_pos hΦ_cont)
  have hWeq := int_valued_const hW_cont hW_int
  have hc0_ne : (2 * (Real.pi : ℂ) * I)⁻¹ ≠ 0 := inv_ne_zero
    (mul_ne_zero (mul_ne_zero two_ne_zero (Complex.ofReal_ne_zero.mpr Real.pi_ne_zero)) I_ne_zero)
  exact mul_left_cancel₀ hc0_ne hWeq

private lemma winding_family_int {F dF : ℝ → ℂ → ℂ} {ρ : ℝ → ℝ}
    (hF_deriv : ∀ t ∈ Set.Icc (0 : ℝ) 1, ∀ θ : ℝ,
      HasDerivAt (fun φ : ℝ => F t (ρ t * exp (φ * I)))
        (dF t (ρ t * exp (θ * I)) * (ρ t * exp (θ * I) * I)) θ)
    (hdF_cont_all : ∀ t ∈ Set.Icc (0 : ℝ) 1, Continuous (fun θ : ℝ => dF t (ρ t * exp (θ * I))))
    (hF_ne : ∀ t ∈ Set.Icc (0 : ℝ) 1, ∀ θ : ℝ, F t (ρ t * exp (θ * I)) ≠ 0) :
    ∀ t ∈ Set.Icc (0 : ℝ) 1, ∃ n : ℤ,
      (2 * (Real.pi : ℂ) * I)⁻¹ * ∫ θ in (0 : ℝ)..(2 * Real.pi),
        (dF t (ρ t * exp (θ * I)) / F t (ρ t * exp (θ * I))) * (ρ t * exp (θ * I) * I) = (n : ℂ) :=
  fun t ht => winding_is_int (hF_deriv t ht) (hF_ne t ht) (hdF_cont_all t ht)

private lemma winding_eq_of_family {F dF : ℝ → ℂ → ℂ} {ρ : ℝ → ℝ}
    (hρ_cont : Continuous ρ)
    (hF_deriv : ∀ t ∈ Set.Icc (0 : ℝ) 1, ∀ θ : ℝ,
      HasDerivAt (fun φ : ℝ => F t (ρ t * exp (φ * I)))
        (dF t (ρ t * exp (θ * I)) * (ρ t * exp (θ * I) * I)) θ)
    (hF_cont : ContinuousOn (fun p : ℝ × ℝ => F p.1 (ρ p.1 * exp (p.2 * I)))
      (Set.Icc 0 1 ×ˢ Set.Icc 0 (2 * Real.pi)))
    (hdF_cont : ContinuousOn (fun p : ℝ × ℝ => dF p.1 (ρ p.1 * exp (p.2 * I)))
      (Set.Icc 0 1 ×ˢ Set.Icc 0 (2 * Real.pi)))
    (hdF_cont_all : ∀ t ∈ Set.Icc (0 : ℝ) 1, Continuous (fun θ : ℝ => dF t (ρ t * exp (θ * I))))
    (hF_ne : ∀ t ∈ Set.Icc (0 : ℝ) 1, ∀ θ : ℝ, F t (ρ t * exp (θ * I)) ≠ 0) :
    ∫ θ in (0 : ℝ)..(2 * Real.pi),
        (dF 1 (ρ 1 * exp (θ * I)) / F 1 (ρ 1 * exp (θ * I))) * (ρ 1 * exp (θ * I) * I) =
    ∫ θ in (0 : ℝ)..(2 * Real.pi),
        (dF 0 (ρ 0 * exp (θ * I)) / F 0 (ρ 0 * exp (θ * I))) * (ρ 0 * exp (θ * I) * I) :=
  winding_eq_of_int_family
    (Φ := fun p : ℝ × ℝ =>
      (dF p.1 (ρ p.1 * exp (p.2 * I)) / F p.1 (ρ p.1 * exp (p.2 * I))) *
        (ρ p.1 * exp (p.2 * I) * I))
    (winding_integrand_cont hρ_cont hF_cont hdF_cont hF_ne)
    (winding_family_int hF_deriv hdF_cont_all hF_ne)

-- Fixed point theorem for holomorphic maps from D into closedBall 0 r (r < 1)
private lemma exists_fixed_pt_of_mapsTo_closedBall {g : ℂ → ℂ} {r : ℝ}
    (hr0 : 0 < r) (hr1 : r < 1)
    (hg : DifferentiableOn ℂ g (ball 0 1))
    (hmap : Set.MapsTo g (ball 0 1) (closedBall 0 r)) :
    ∃ z ∈ ball (0 : ℂ) 1, g z = z := by
  by_contra hnofix
  push Not at hnofix
  set R : ℝ := (r + 1) / 2
  have hRr : r < R := by dsimp [R]; linarith
  have hR1 : R < 1 := by dsimp [R]; linarith
  have hR0 : 0 < R := by linarith
  have hg_deriv : ∀ z ∈ ball (0 : ℂ) 1, HasDerivAt g (deriv g z) z :=
    fun z hz => (hg.differentiableAt (isOpen_ball.mem_nhds hz)).hasDerivAt
  have hg'_cont : ContinuousOn (deriv g) (ball 0 1) :=
    (hg.analyticOnNhd isOpen_ball).deriv.continuousOn
  have hg_cont : ContinuousOn g (ball 0 1) := hg.continuousOn
  -- Homotopy 1: F t z = z - t * g z, ρ t = R
  have h1 := winding_eq_of_family (F := fun t z => z - (t : ℂ) * g z)
    (dF := fun t z => 1 - (t : ℂ) * deriv g z) (ρ := fun _ => R)
    continuous_const
    (fun t _ θ => by
      have hz : (R : ℂ) * exp (θ * I) ∈ ball (0 : ℂ) 1 := by
        rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg hR0.le,
          Complex.norm_exp_ofReal_mul_I, mul_one]; exact hR1
      have harg : HasDerivAt (fun φ : ℝ => (R : ℂ) * exp (φ * I))
          ((R : ℂ) * exp (θ * I) * I) θ := by
        have h1 : HasDerivAt (fun φ : ℝ => (φ : ℂ) * I) I θ := by
          simpa using (Complex.ofRealCLM.hasDerivAt (x := θ)).mul_const I
        have h2 := h1.cexp.const_mul (R : ℂ)
        exact h2.congr_deriv (by ring)
      have hcomp := (hg_deriv _ hz).comp θ harg
      exact (harg.sub (hcomp.const_mul (t : ℂ))).congr_deriv (by ring))
    (by
      have hz_cont : Continuous (fun p : ℝ × ℝ => (R : ℂ) * exp (p.2 * I)) :=
        continuous_const.mul (Complex.continuous_exp.comp
          ((Complex.continuous_ofReal.comp continuous_snd).mul continuous_const))
      have hz_mem : ∀ p : ℝ × ℝ, (R : ℂ) * exp (p.2 * I) ∈ ball (0 : ℂ) 1 := fun p => by
        rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg hR0.le,
          Complex.norm_exp_ofReal_mul_I, mul_one]; exact hR1
      exact hz_cont.continuousOn.sub ((Complex.continuous_ofReal.comp continuous_fst).continuousOn.mul
        (hg_cont.comp hz_cont.continuousOn fun p _ => hz_mem p)))
    (by
      have hz_cont : Continuous (fun p : ℝ × ℝ => (R : ℂ) * exp (p.2 * I)) :=
        continuous_const.mul (Complex.continuous_exp.comp
          ((Complex.continuous_ofReal.comp continuous_snd).mul continuous_const))
      have hz_mem : ∀ p : ℝ × ℝ, (R : ℂ) * exp (p.2 * I) ∈ ball (0 : ℂ) 1 := fun p => by
        rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg hR0.le,
          Complex.norm_exp_ofReal_mul_I, mul_one]; exact hR1
      exact continuousOn_const.sub ((Complex.continuous_ofReal.comp continuous_fst).continuousOn.mul
        (hg'_cont.comp hz_cont.continuousOn fun p _ => hz_mem p)))
    (fun t _ => by
      have hz_cont : Continuous (fun θ : ℝ => (R : ℂ) * exp (θ * I)) :=
        continuous_const.mul (Complex.continuous_exp.comp
          ((Complex.continuous_ofReal.mul continuous_const)))
      have hz_mem : ∀ θ : ℝ, (R : ℂ) * exp (θ * I) ∈ ball (0 : ℂ) 1 := fun θ => by
        rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg hR0.le,
          Complex.norm_exp_ofReal_mul_I, mul_one]; exact hR1
      exact continuous_const.sub (continuous_const.mul
        (hg'_cont.comp_continuous hz_cont hz_mem)))
    (fun t ht θ hz0 => by
      have hz : (R : ℂ) * exp (θ * I) ∈ ball (0 : ℂ) 1 := by
        rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg hR0.le,
          Complex.norm_exp_ofReal_mul_I, mul_one]; exact hR1
      have hnorm_g : ‖g ((R : ℂ) * exp (θ * I))‖ ≤ r := mem_closedBall_zero_iff.mp (hmap hz)
      have heq : (R : ℂ) * exp (θ * I) = (t : ℂ) * g ((R : ℂ) * exp (θ * I)) := sub_eq_zero.mp hz0
      have hnorm_eq := congr_arg norm heq
      rw [norm_mul, Complex.norm_real, Real.norm_of_nonneg hR0.le, Complex.norm_exp_ofReal_mul_I,
        mul_one, norm_mul, Complex.norm_real, Real.norm_of_nonneg ht.1] at hnorm_eq
      have : t * ‖g ((R : ℂ) * exp (θ * I))‖ ≤ 1 * r :=
        mul_le_mul ht.2 hnorm_g (norm_nonneg _) zero_le_one
      linarith)
  -- Homotopy 2: F s z = z - g z, ρ s = s * R
  have h2 := winding_eq_of_family (F := fun _ z => z - g z)
    (dF := fun _ z => 1 - deriv g z) (ρ := fun s => s * R)
    (continuous_id.mul continuous_const)
    (fun s hs θ => by
      have hz : ((s * R : ℝ) : ℂ) * exp (θ * I) ∈ ball (0 : ℂ) 1 := by
        rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg (mul_nonneg hs.1 hR0.le),
          Complex.norm_exp_ofReal_mul_I, mul_one]
        nlinarith [hs.2]
      have harg : HasDerivAt (fun φ : ℝ => ((s * R : ℝ) : ℂ) * exp (φ * I))
          (((s * R : ℝ) : ℂ) * exp (θ * I) * I) θ := by
        have h1 : HasDerivAt (fun φ : ℝ => (φ : ℂ) * I) I θ := by
          simpa using (Complex.ofRealCLM.hasDerivAt (x := θ)).mul_const I
        have h2 := h1.cexp.const_mul ((s * R : ℝ) : ℂ)
        exact h2.congr_deriv (by ring)
      have hcomp := (hg_deriv _ hz).comp θ harg
      exact (harg.sub hcomp).congr_deriv (by ring))
    (by
      have hz_cont : Continuous (fun p : ℝ × ℝ => ((p.1 * R : ℝ) : ℂ) * exp (p.2 * I)) :=
        (Complex.continuous_ofReal.comp (continuous_fst.mul continuous_const)).mul
          (Complex.continuous_exp.comp ((Complex.continuous_ofReal.comp continuous_snd).mul continuous_const))
      have hz_mem : ∀ p ∈ Set.Icc (0 : ℝ) 1 ×ˢ Set.Icc (0 : ℝ) (2 * Real.pi),
          ((p.1 * R : ℝ) : ℂ) * exp (p.2 * I) ∈ ball (0 : ℂ) 1 := fun p hp => by
        rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg (mul_nonneg hp.1.1 hR0.le),
          Complex.norm_exp_ofReal_mul_I, mul_one]; nlinarith [hp.1.2]
      exact hz_cont.continuousOn.sub (hg_cont.comp hz_cont.continuousOn hz_mem))
    (by
      have hz_cont : Continuous (fun p : ℝ × ℝ => ((p.1 * R : ℝ) : ℂ) * exp (p.2 * I)) :=
        (Complex.continuous_ofReal.comp (continuous_fst.mul continuous_const)).mul
          (Complex.continuous_exp.comp ((Complex.continuous_ofReal.comp continuous_snd).mul continuous_const))
      have hz_mem : ∀ p ∈ Set.Icc (0 : ℝ) 1 ×ˢ Set.Icc (0 : ℝ) (2 * Real.pi),
          ((p.1 * R : ℝ) : ℂ) * exp (p.2 * I) ∈ ball (0 : ℂ) 1 := fun p hp => by
        rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg (mul_nonneg hp.1.1 hR0.le),
          Complex.norm_exp_ofReal_mul_I, mul_one]; nlinarith [hp.1.2]
      exact continuousOn_const.sub (hg'_cont.comp hz_cont.continuousOn hz_mem))
    (fun s hs => by
      have hz_cont : Continuous (fun θ : ℝ => ((s * R : ℝ) : ℂ) * exp (θ * I)) :=
        continuous_const.mul (Complex.continuous_exp.comp
          ((Complex.continuous_ofReal.mul continuous_const)))
      have hz_mem : ∀ θ : ℝ, ((s * R : ℝ) : ℂ) * exp (θ * I) ∈ ball (0 : ℂ) 1 := fun θ => by
        rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg (mul_nonneg hs.1 hR0.le),
          Complex.norm_exp_ofReal_mul_I, mul_one]; nlinarith [hs.2]
      exact continuous_const.sub (hg'_cont.comp_continuous hz_cont hz_mem))
    (fun s hs θ hz0 => by
      have hz : ((s * R : ℝ) : ℂ) * exp (θ * I) ∈ ball (0 : ℂ) 1 := by
        rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg (mul_nonneg hs.1 hR0.le),
          Complex.norm_exp_ofReal_mul_I, mul_one]; nlinarith [hs.2]
      exact hnofix _ hz (sub_eq_zero.mp hz0).symm)
  have hval0 : ∫ θ in (0 : ℝ)..(2 * Real.pi),
      ((1 - (0 : ℂ) * deriv g ((R : ℂ) * exp (θ * I))) / ((R : ℂ) * exp (θ * I) - (0 : ℂ) * g ((R : ℂ) * exp (θ * I)))) *
        ((R : ℂ) * exp (θ * I) * I) = 2 * (Real.pi : ℂ) * I := by
    have hcongr : ∀ θ : ℝ,
        ((1 - (0 : ℂ) * deriv g ((R : ℂ) * exp (θ * I))) /
          ((R : ℂ) * exp (θ * I) - (0 : ℂ) * g ((R : ℂ) * exp (θ * I)))) *
          ((R : ℂ) * exp (θ * I) * I) = I := by
      intro θ
      have hne : (R : ℂ) * exp (θ * I) ≠ 0 :=
        mul_ne_zero (Complex.ofReal_ne_zero.mpr hR0.ne') (Complex.exp_ne_zero _)
      field_simp [hne]
      ring
    simp_rw [hcongr]
    simp [mul_assoc]
  have hval_zero : ∫ θ in (0 : ℝ)..(2 * Real.pi),
      ((1 - deriv g (((0 * R : ℝ) : ℂ) * exp (θ * I))) /
        (((0 * R : ℝ) : ℂ) * exp (θ * I) - g (((0 * R : ℝ) : ℂ) * exp (θ * I)))) *
        (((0 * R : ℝ) : ℂ) * exp (θ * I) * I) = 0 := by
    simp
  simp only [Complex.ofReal_one, Complex.ofReal_zero, one_mul] at h1 h2
  rw [hval0] at h1
  rw [hval_zero] at h2
  have h2piI : (2 * (Real.pi : ℂ) * I) ≠ 0 :=
    mul_ne_zero (mul_ne_zero two_ne_zero (Complex.ofReal_ne_zero.mpr Real.pi_ne_zero)) I_ne_zero
  exact h2piI (h1.symm.trans h2)

theorem problem7 (f : ℂ → ℂ)
    (hf : DifferentiableOn ℂ f (Metric.ball 0 1))
    (hm : Set.MapsTo f (Metric.ball 0 1) (Metric.ball 0 1))
    (hfix : ∀ z ∈ Metric.ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧
      TendstoLocallyUniformlyOn (fun n : ℕ => f^[n]) (fun _ => w)
        Filter.atTop (Metric.ball 0 1) := by
  -- Step 1: Approximate f by f_k(z) = r_k * f(z) and find fixed points z_k ∈ ball 0 1
  let rseq : ℕ → ℝ := fun k => 1 - 1 / ((k : ℝ) + 2)
  have hr_pos : ∀ k, 0 < rseq k := fun k => by
    dsimp [rseq]; have : (0 : ℝ) < (k : ℝ) + 2 := by positivity
    have : 1 / ((k : ℝ) + 2) < 1 := by rw [div_lt_one (by positivity)]; linarith
    linarith
  have hr_lt : ∀ k, rseq k < 1 := fun k => by
    dsimp [rseq]
    have hpos : 0 < 1 / ((k : ℝ) + 2) := by positivity
    linarith
  have hr_tend : Tendsto rseq atTop (nhds 1) := by
    have h1 : Tendsto (fun k : ℕ => 1 / ((k : ℝ) + 2)) atTop (nhds 0) :=
      tendsto_const_nhds.div_atTop (tendsto_natCast_atTop_atTop.atTop_add tendsto_const_nhds)
    simpa [rseq] using tendsto_const_nhds.sub h1
  have hex_zk : ∀ k : ℕ, ∃ z ∈ ball (0 : ℂ) 1, (rseq k : ℂ) * f z = z := by
    intro k
    refine exists_fixed_pt_of_mapsTo_closedBall (hr_pos k) (hr_lt k)
      ((differentiableOn_const _).mul hf) ?_
    intro z hz
    rw [mem_closedBall_zero_iff, norm_mul, Complex.norm_real,
      Real.norm_of_nonneg (hr_pos k).le]
    have hfz : ‖f z‖ < 1 := mem_ball_zero_iff.mp (hm hz)
    nlinarith [hr_pos k, norm_nonneg (f z)]
  choose zseq hz_mem hz_fix using hex_zk
  -- Step 2: Extract convergent subsequence z_{k_j} → w with ‖w‖ = 1
  obtain ⟨w, hw_cl, κ, hκ, hκ_tend⟩ := (isCompact_closedBall (0 : ℂ) 1).tendsto_subseq
    (x := zseq) (fun k => ball_subset_closedBall (hz_mem k))
  have hw_norm : ‖w‖ = 1 := by
    have hle : ‖w‖ ≤ 1 := mem_closedBall_zero_iff.mp hw_cl
    refine le_antisymm hle ?_
    by_contra hlt
    push Not at hlt
    have hw_mem : w ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr hlt
    have hf_tend : Tendsto (fun j => f (zseq (κ j))) atTop (nhds (f w)) :=
      (hf.continuousOn.continuousAt (isOpen_ball.mem_nhds hw_mem)).tendsto.comp hκ_tend
    have hlhs : Tendsto (fun j => (rseq (κ j) : ℂ) * f (zseq (κ j))) atTop (nhds (f w)) := by
      simpa using (Complex.continuous_ofReal.tendsto 1 |>.comp (hr_tend.comp hκ.tendsto_atTop)).mul hf_tend
    have heq : (fun j => (rseq (κ j) : ℂ) * f (zseq (κ j))) = fun j => zseq (κ j) :=
      funext fun j => hz_fix (κ j)
    rw [heq] at hlhs
    exact hfix w hw_mem (tendsto_nhds_unique hlhs hκ_tend)
  -- Step 3: Wolff's horocycle inequality via Schwarz-Pick and Cayley transform
  let F : ℂ → ℂ := fun z => (w + z) / (w - z)
  have hF_re : ∀ z ∈ ball (0 : ℂ) 1, (F z).re = (1 - ‖z‖ ^ 2) / ‖w - z‖ ^ 2 := by
    intro z hz
    have hne : w - z ≠ 0 := by
      intro h; have : ‖z‖ = 1 := by rw [← sub_eq_zero.mp h, hw_norm]
      linarith [mem_ball_zero_iff.mp hz]
    have h : F z = ((w + z) * starRingEnd ℂ (w - z)) / (normSq (w - z) : ℂ) := by
      dsimp [F]
      rw [div_eq_div_iff hne (Complex.ofReal_ne_zero.mpr (normSq_pos.mpr hne).ne')]
      rw [mul_assoc, mul_comm (starRingEnd ℂ (w - z)), Complex.mul_conj]
    rw [h, div_ofReal_re, normSq_eq_norm_sq]
    congr 1
    simp only [mul_re, add_re, add_im, sub_re, sub_im, conj_re, conj_im]
    simp only [← normSq_eq_norm_sq, normSq_apply]
    have hw1 : w.re * w.re + w.im * w.im = 1 := by
      have := congr_arg (fun x : ℝ => x ^ 2) hw_norm
      rw [← normSq_eq_norm_sq, normSq_apply] at this; linarith
    linarith
  have hF_re_pos : ∀ z ∈ ball (0 : ℂ) 1, 0 < (F z).re := by
    intro z hz
    rw [hF_re z hz]
    have hz1 : ‖z‖ < 1 := mem_ball_zero_iff.mp hz
    have hne : w - z ≠ 0 := by
      intro h
      have : ‖z‖ = 1 := by rw [← sub_eq_zero.mp h, hw_norm]
      linarith
    exact div_pos (by nlinarith [norm_nonneg z]) (pow_pos (norm_pos_iff.mpr hne) 2)
  have hF_mono : ∀ z ∈ ball (0 : ℂ) 1, (F z).re ≤ (F (f z)).re := by
    intro z hz
    have hineq : ∀ k : ℕ,
        (1 - ‖z‖ ^ 2) / ‖1 - starRingEnd ℂ (zseq k) * z‖ ^ 2 ≤
        (1 - ‖(rseq k : ℂ) * f z‖ ^ 2) / ‖1 - starRingEnd ℂ (zseq k) * ((rseq k : ℂ) * f z)‖ ^ 2 := by
      intro k
      let fk : ℂ → ℂ := fun u => (rseq k : ℂ) * f u
      have hfk_diff : DifferentiableOn ℂ fk (ball 0 1) := (differentiableOn_const _).mul hf
      have hfk_map : Set.MapsTo fk (ball 0 1) (ball 0 1) := fun u hu => by
        rw [mem_ball_zero_iff, norm_mul, Complex.norm_real, Real.norm_of_nonneg (hr_pos k).le]
        have := mem_ball_zero_iff.mp (hm hu)
        nlinarith [hr_pos k, hr_lt k, norm_nonneg (f u)]
      have hsp := schwarz_pick hfk_diff hfk_map (hz_mem k) hz
      rw [show fk (zseq k) = zseq k from hz_fix k] at hsp
      have hsq : ‖mobius (zseq k) (fk z)‖ ^ 2 ≤ ‖mobius (zseq k) z‖ ^ 2 :=
        pow_le_pow_left₀ (norm_nonneg _) hsp 2
      have h1 : 1 - ‖mobius (zseq k) z‖ ^ 2 ≤ 1 - ‖mobius (zseq k) (fk z)‖ ^ 2 := by linarith
      rw [one_sub_norm_sq_mobius (mem_ball_zero_iff.mp (hz_mem k)) (mem_ball_zero_iff.mp hz),
          one_sub_norm_sq_mobius (mem_ball_zero_iff.mp (hz_mem k)) (mem_ball_zero_iff.mp (hfk_map hz))] at h1
      have hc : 0 < 1 - ‖zseq k‖ ^ 2 := by
        nlinarith [mem_ball_zero_iff.mp (hz_mem k), norm_nonneg (zseq k)]
      have h1' : (1 - ‖zseq k‖ ^ 2) * ((1 - ‖z‖ ^ 2) / ‖1 - starRingEnd ℂ (zseq k) * z‖ ^ 2) ≤
          (1 - ‖zseq k‖ ^ 2) * ((1 - ‖fk z‖ ^ 2) / ‖1 - starRingEnd ℂ (zseq k) * fk z‖ ^ 2) := by
        simpa only [mul_div_assoc] using h1
      exact le_of_mul_le_mul_left h1' hc
    have hnorm_eq : ∀ u : ℂ, ‖1 - starRingEnd ℂ w * u‖ = ‖w - u‖ := by
      intro u
      have hw_conj : starRingEnd ℂ w * w = 1 := by
        rw [mul_comm, Complex.mul_conj', hw_norm]; simp
      calc ‖1 - starRingEnd ℂ w * u‖ = ‖starRingEnd ℂ w * w - starRingEnd ℂ w * u‖ := by rw [hw_conj]
        _ = ‖starRingEnd ℂ w * (w - u)‖ := by ring_nf
        _ = ‖w - u‖ := by rw [norm_mul, norm_conj, hw_norm, one_mul]
    have hden1 : ‖w - z‖ ≠ 0 := norm_ne_zero_iff.mpr fun h => by
      have : ‖z‖ = 1 := by rw [← sub_eq_zero.mp h, hw_norm]
      linarith [mem_ball_zero_iff.mp hz]
    have hden2 : ‖w - f z‖ ≠ 0 := norm_ne_zero_iff.mpr fun h => by
      have : ‖f z‖ = 1 := by rw [← sub_eq_zero.mp h, hw_norm]
      linarith [mem_ball_zero_iff.mp (hm hz)]
    have hlimL : Tendsto (fun j => (1 - ‖z‖ ^ 2) / ‖1 - starRingEnd ℂ (zseq (κ j)) * z‖ ^ 2)
        atTop (nhds ((1 - ‖z‖ ^ 2) / ‖w - z‖ ^ 2)) := by
      rw [← hnorm_eq z]
      refine tendsto_const_nhds.div ?_ (pow_ne_zero 2 (by rwa [hnorm_eq]))
      exact (((continuous_const.sub ((Complex.continuous_conj.mul continuous_const))).norm.pow 2).tendsto w).comp hκ_tend
    have hlimR : Tendsto (fun j => (1 - ‖(rseq (κ j) : ℂ) * f z‖ ^ 2) /
          ‖1 - starRingEnd ℂ (zseq (κ j)) * ((rseq (κ j) : ℂ) * f z)‖ ^ 2)
        atTop (nhds ((1 - ‖f z‖ ^ 2) / ‖w - f z‖ ^ 2)) := by
      have hfk_tend : Tendsto (fun j => (rseq (κ j) : ℂ) * f z) atTop (nhds (f z)) := by
        simpa using (Complex.continuous_ofReal.tendsto 1 |>.comp (hr_tend.comp hκ.tendsto_atTop)).mul tendsto_const_nhds
      rw [← hnorm_eq (f z)]
      refine (tendsto_const_nhds.sub (hfk_tend.norm.pow 2)).div ?_ (pow_ne_zero 2 (by rwa [hnorm_eq]))
      exact ((tendsto_const_nhds.sub ((Complex.continuous_conj.tendsto w |>.comp hκ_tend).mul hfk_tend)).norm.pow 2)
    rw [hF_re z hz, hF_re (f z) (hm hz)]
    exact le_of_tendsto_of_tendsto hlimL hlimR (Eventually.of_forall fun j => hineq (κ j))
  -- Iterates map ball 0 1 to ball 0 1 and are holomorphic
  have hiter_map : ∀ n : ℕ, Set.MapsTo f^[n] (ball 0 1) (ball 0 1) := by
    intro n; induction n with
    | zero => exact Set.mapsTo_id _
    | succ n ih => intro z hz; rw [Function.iterate_succ_apply']; exact hm (ih hz)
  have hiter_diff : ∀ n : ℕ, DifferentiableOn ℂ f^[n] (ball 0 1) := by
    intro n; induction n with
    | zero => exact differentiableOn_id
    | succ n ih => intro z hz; rw [Function.iterate_succ']; exact (hf.comp ih (hiter_map n)) z hz
  -- Uniform Lipschitz bound on ball z₀ δ when ball z₀ (2δ) ⊆ ball 0 1
  have hlip : ∀ (z₀ : ℂ) (δ : ℝ), 0 < δ → ‖z₀‖ + 2 * δ ≤ 1 →
      ∀ n : ℕ, ∀ z₁ ∈ ball z₀ δ, ∀ z₂ ∈ ball z₀ δ,
        dist (f^[n] z₁) (f^[n] z₂) ≤ (2 / δ) * dist z₁ z₂ := by
    intro z₀ δ hδ hsub n z₁ hz₁ z₂ hz₂
    have hball_sub : ball z₁ δ ⊆ ball 0 1 := fun u hu => by
      rw [mem_ball_zero_iff]
      rw [mem_ball, dist_eq_norm] at hu hz₁
      have : ‖u‖ ≤ ‖u - z₁‖ + ‖z₁ - z₀‖ + ‖z₀‖ := by
        calc ‖u‖ = ‖(u - z₁) + (z₁ - z₀) + z₀‖ := by ring_nf
          _ ≤ ‖(u - z₁) + (z₁ - z₀)‖ + ‖z₀‖ := norm_add_le _ _
          _ ≤ ‖u - z₁‖ + ‖z₁ - z₀‖ + ‖z₀‖ := by linarith [norm_add_le (u - z₁) (z₁ - z₀)]
      linarith
    have hmaps : Set.MapsTo (f^[n]) (ball z₁ δ) (closedBall (f^[n] z₁) 2) := fun u hu => by
      rw [mem_closedBall, dist_eq_norm]
      have h1 : ‖f^[n] u‖ < 1 := mem_ball_zero_iff.mp (hiter_map n (hball_sub hu))
      have h2 : ‖f^[n] z₁‖ < 1 := mem_ball_zero_iff.mp (hiter_map n (hball_sub (mem_ball_self hδ)))
      linarith [norm_sub_le (f^[n] u) (f^[n] z₁)]
    by_cases h2 : z₂ ∈ ball z₁ δ
    · rw [dist_comm (f^[n] z₁), dist_comm z₁]
      exact Complex.dist_le_div_mul_dist_of_mapsTo_ball ((hiter_diff n).mono hball_sub) hmaps h2
    · have hge : δ ≤ dist z₁ z₂ := by
        rw [mem_ball, dist_comm] at h2; linarith
      have hd_le : dist (f^[n] z₁) (f^[n] z₂) ≤ 2 := by
        rw [dist_eq_norm]
        have hz₁' : z₁ ∈ ball 0 1 := hball_sub (mem_ball_self hδ)
        have hz₂' : z₂ ∈ ball 0 1 := by
          rw [mem_ball_zero_iff]; rw [mem_ball, dist_eq_norm] at hz₂
          calc ‖z₂‖ = ‖(z₂ - z₀) + z₀‖ := by ring_nf
            _ ≤ ‖z₂ - z₀‖ + ‖z₀‖ := norm_add_le _ _
            _ < 1 := by linarith
        linarith [norm_sub_le (f^[n] z₁) (f^[n] z₂),
          mem_ball_zero_iff.mp (hiter_map n hz₁'), mem_ball_zero_iff.mp (hiter_map n hz₂')]
      calc dist (f^[n] z₁) (f^[n] z₂) ≤ 2 := hd_le
        _ = (2 / δ) * δ := by field_simp [hδ.ne']
        _ ≤ (2 / δ) * dist z₁ z₂ := mul_le_mul_of_nonneg_left hge (by positivity)
  -- Step 4: Pointwise convergence f^[n] z → w for all z ∈ ball 0 1
  have hpt : ∀ z ∈ ball (0 : ℂ) 1, Tendsto (fun n : ℕ => f^[n] z) atTop (nhds w) := by
    intro z hz
    -- Show every convergent subsequence has limit w
    have hlim_eq : ∀ (α : ℂ) (φ : ℕ → ℕ), StrictMono φ →
        Tendsto (fun j => f^[φ j] z) atTop (nhds α) → α = w := by
      intro α φ hφ hα_tend
      have hα_le : ‖α‖ ≤ 1 := by
        refine le_of_tendsto hα_tend.norm (Eventually.of_forall fun j => ?_)
        exact (mem_ball_zero_iff.mp (hiter_map (φ j) hz)).le
      by_cases hα1 : ‖α‖ = 1
      · -- Boundary limit: horocycle forces α = w
        have hre_iter : ∀ n : ℕ, (F z).re ≤ (F (f^[n] z)).re := by
          intro n; induction n with
          | zero => simp
          | succ n ih => rw [Function.iterate_succ_apply']; exact ih.trans (hF_mono _ (hiter_map n hz))
        have hbound : ∀ j : ℕ, ‖w - f^[φ j] z‖ ^ 2 ≤ (1 - ‖f^[φ j] z‖ ^ 2) / (F z).re := by
          intro j
          have h1 := hre_iter (φ j)
          rw [hF_re (f^[φ j] z) (hiter_map (φ j) hz)] at h1
          have hpos_re : 0 < (F z).re := hF_re_pos z hz
          have hne : w - f^[φ j] z ≠ 0 := by
            intro h; have : ‖f^[φ j] z‖ = 1 := by rw [← sub_eq_zero.mp h, hw_norm]
            linarith [mem_ball_zero_iff.mp (hiter_map (φ j) hz)]
          have hpos_n : 0 < ‖w - f^[φ j] z‖ ^ 2 := pow_pos (norm_pos_iff.mpr hne) 2
          rw [le_div_iff₀ hpos_re]
          rw [le_div_iff₀ hpos_n] at h1
          linarith
        have hlimL : Tendsto (fun j => ‖w - f^[φ j] z‖ ^ 2) atTop (nhds (‖w - α‖ ^ 2)) :=
          ((tendsto_const_nhds.sub hα_tend).norm.pow 2)
        have hlimR : Tendsto (fun j => (1 - ‖f^[φ j] z‖ ^ 2) / (F z).re) atTop (nhds 0) := by
          have := (tendsto_const_nhds (x := (1 : ℝ)).sub (hα_tend.norm.pow 2)).div_const (F z).re
          simpa [hα1] using this
        have hle0 : ‖w - α‖ ^ 2 ≤ 0 := le_of_tendsto_of_tendsto hlimL hlimR (Eventually.of_forall hbound)
        have h0 : ‖w - α‖ = 0 := by nlinarith [norm_nonneg (w - α)]
        exact (sub_eq_zero.mp (norm_eq_zero.mp h0)).symm
      · -- Interior limit α ∈ ball 0 1: derive contradiction via max modulus on Cayley transform
        exfalso
        have hα_ball : α ∈ ball (0 : ℂ) 1 := mem_ball_zero_iff.mpr (lt_of_le_of_ne hα_le hα1)
        -- Use monotonicity of (F (f^[n] z)).re directly!
        have hF_cont_at : ∀ u ∈ ball (0 : ℂ) 1, ContinuousAt F u := fun u hu => by
          refine (continuousAt_const.add continuousAt_id).div (continuousAt_const.sub continuousAt_id) ?_
          intro h; have : ‖u‖ = 1 := by rw [← sub_eq_zero.mp h, hw_norm]
          linarith [mem_ball_zero_iff.mp hu]
        have hmono_iter : ∀ n : ℕ, (F (f^[n] z)).re ≤ (F (f^[n + 1] z)).re := fun n => by
          rw [Function.iterate_succ_apply']; exact hF_mono _ (hiter_map n hz)
        have hmono_nat : Monotone (fun n : ℕ => (F (f^[n] z)).re) :=
          monotone_nat_of_le_succ hmono_iter
        have hre_sub : Tendsto (fun j => (F (f^[φ j] z)).re) atTop (nhds (F α).re) :=
          (Complex.continuous_re.continuousAt.comp (hF_cont_at α hα_ball)).tendsto.comp hα_tend
        have hre_all : Tendsto (fun n : ℕ => (F (f^[n] z)).re) atTop (nhds (F α).re) := by
          have hle_all : ∀ n : ℕ, (F (f^[n] z)).re ≤ (F α).re := fun n =>
            ge_of_tendsto hre_sub (by
              filter_upwards [Filter.eventually_ge_atTop n] with j hj
              exact hmono_nat (hj.trans (hφ.id_le j)))
          have hbdd : BddAbove (Set.range fun n : ℕ => (F (f^[n] z)).re) :=
            ⟨(F α).re, by rintro _ ⟨n, rfl⟩; exact hle_all n⟩
          have ht := tendsto_atTop_ciSup hmono_nat hbdd
          have heq_sup : ⨆ n : ℕ, (F (f^[n] z)).re = (F α).re :=
            tendsto_nhds_unique (ht.comp hφ.tendsto_atTop) hre_sub
          exact heq_sup ▸ ht
        have hfα_tend : Tendsto (fun j => f^[φ j + 1] z) atTop (nhds (f α)) := by
          have : (fun j => f^[φ j + 1] z) = fun j => f (f^[φ j] z) :=
            funext fun j => Function.iterate_succ_apply' f (φ j) z
          rw [this]
          exact (hf.continuousOn.continuousAt (isOpen_ball.mem_nhds hα_ball)).tendsto.comp hα_tend
        have hre_shift : Tendsto (fun j => (F (f^[φ j + 1] z)).re) atTop (nhds (F (f α)).re) :=
          (Complex.continuous_re.continuousAt.comp (hF_cont_at (f α) (hm hα_ball))).tendsto.comp hfα_tend
        have hre_shift2 : Tendsto (fun j => (F (f^[φ j + 1] z)).re) atTop (nhds (F α).re) :=
          hre_all.comp ((tendsto_add_atTop_nat 1).comp hφ.tendsto_atTop)
        have hre_eq : (F (f α)).re = (F α).re := tendsto_nhds_unique hre_shift hre_shift2
        -- Maximum modulus principle on h(u) = exp (-(F (f u) - F u))
        let h : ℂ → ℂ := fun u => exp (-(F (f u) - F u))
        have hF_diff : DifferentiableOn ℂ F (ball 0 1) := by
          intro u hu
          refine DifferentiableAt.differentiableWithinAt ?_
          refine (differentiableAt_const w |>.add differentiableAt_id).div
            (differentiableAt_const w |>.sub differentiableAt_id) ?_
          intro he; have : ‖u‖ = 1 := by rw [← sub_eq_zero.mp he, hw_norm]
          linarith [mem_ball_zero_iff.mp hu]
        have hh_diff : DifferentiableOn ℂ h (ball 0 1) :=
          (((hF_diff.comp hf hm).sub hF_diff).neg).cexp
        have hh_max : IsMaxOn (norm ∘ h) (ball 0 1) α := by
          intro u hu
          simp only [Function.comp_apply, h, Complex.norm_exp, neg_re, sub_re]
          rw [hre_eq, sub_self, neg_zero]
          exact Real.exp_le_exp.mpr (by linarith [hF_mono u hu])
        have hh_const : ∀ u ∈ ball (0 : ℂ) 1, h u = h α := fun u hu =>
          Complex.eqOn_of_isPreconnected_of_isMaxOn_norm
            (convex_ball 0 1).isPreconnected isOpen_ball hh_diff hα_ball hh_max hu
        -- Deduce F (f u) - F u is constant on ball 0 1
        have hderiv0 : ∀ u ∈ ball (0 : ℂ) 1, deriv (fun v => F (f v) - F v) u = 0 := by
          intro u hu
          have h1 : HasDerivAt (fun v => F (f v) - F v) (deriv (fun v => F (f v) - F v) u) u :=
            (((hF_diff.comp hf hm).sub hF_diff).differentiableAt (isOpen_ball.mem_nhds hu)).hasDerivAt
          have h2 : HasDerivAt h (h u * -deriv (fun v => F (f v) - F v) u) u := by
            simpa [h] using h1.neg.cexp
          have h3 : HasDerivAt h 0 u := by
            refine (hasDerivAt_const u (h α)).congr_of_eventuallyEq ?_
            filter_upwards [isOpen_ball.mem_nhds hu] with v hv
            exact hh_const v hv
          have heq := h2.unique h3
          have hne : h u ≠ 0 := Complex.exp_ne_zero _
          exact neg_eq_zero.mp ((mul_eq_zero.mp heq).resolve_left hne)
        have hF_shift : ∀ u ∈ ball (0 : ℂ) 1, F (f u) - F u = F (f α) - F α :=
          fun u hu => (convex_ball (0 : ℂ) 1).is_const_of_fderivWithin_eq_zero
            ((hF_diff.comp hf hm).sub hF_diff)
            (fun v hv => by
              rw [fderivWithin_eq_fderiv (isOpen_ball.uniqueDiffWithinAt hv)
                (((hF_diff.comp hf hm).sub hF_diff).differentiableAt (isOpen_ball.mem_nhds hv))]
              ext
              simp only [fderiv_eq_smul_deriv, smul_eq_mul, one_mul, zero_apply]
              exact hderiv0 v hv)
            hu hα_ball
        set c : ℂ := F (f α) - F α
        by_cases hc0 : c = 0
        · -- c = 0 implies F (f 0) = F 0, hence f 0 = 0, contradicting hfix
          have h0 : F (f 0) = F 0 := sub_eq_zero.mp (by rw [hF_shift 0 (mem_ball_self one_pos), hc0])
          have hf0 : f 0 = 0 := by
            have hne1 : w - f 0 ≠ 0 := fun he => by
              have : ‖f 0‖ = 1 := by rw [← sub_eq_zero.mp he, hw_norm]
              linarith [mem_ball_zero_iff.mp (hm (mem_ball_self one_pos))]
            have hne2 : w - 0 ≠ 0 := by simpa using norm_ne_zero_iff.mp (by rw [hw_norm]; norm_num)
            dsimp [F] at h0
            rw [div_eq_div_iff hne1 hne2] at h0
            have : 2 * w * f 0 = 0 := by linear_combination h0
            exact (mul_eq_zero.mp this).resolve_left
              (mul_ne_zero two_ne_zero (norm_ne_zero_iff.mp (by rw [hw_norm]; norm_num)))
          exact hfix 0 (mem_ball_self one_pos) hf0
        · -- c ≠ 0 implies F (f^[n] z) = F z + n * c, so ‖F (f^[n] z)‖ → ∞
          have hiter_F : ∀ n : ℕ, F (f^[n] z) = F z + (n : ℂ) * c := by
            intro n; induction n with
            | zero => simp
            | succ n ih =>
              rw [Function.iterate_succ_apply']
              have hstep := hF_shift (f^[n] z) (hiter_map n hz)
              push_cast; linear_combination hstep + ih
          have hF_tend : Tendsto (fun j => F (f^[φ j] z)) atTop (nhds (F α)) :=
            (hF_cont_at α hα_ball).tendsto.comp hα_tend
          have hbd : ∀ᶠ j in atTop, ‖F (f^[φ j] z)‖ ≤ ‖F α‖ + 1 := by
            obtain ⟨N, hN⟩ := Metric.tendsto_atTop.mp hF_tend 1 one_pos
            rw [Filter.eventually_atTop]
            exact ⟨N, fun j hj => by
              have hlt := hN j hj; rw [dist_eq_norm] at hlt
              have htri : ‖F (f^[φ j] z)‖ ≤ ‖F (f^[φ j] z) - F α‖ + ‖F α‖ := by
                simpa using norm_add_le (F (f^[φ j] z) - F α) (F α)
              linarith⟩
          have hinf : Tendsto (fun j => ‖F z + (φ j : ℂ) * c‖) atTop atTop := by
            have h1 : Tendsto (fun j => (φ j : ℝ) * ‖c‖ - ‖F z‖) atTop atTop := by
              simpa [sub_eq_add_neg] using
                ((tendsto_natCast_atTop_atTop.comp hφ.tendsto_atTop).atTop_mul_const
                  (norm_pos_iff.mpr hc0)).atTop_add (tendsto_const_nhds (x := -‖F z‖))
            refine tendsto_atTop_mono (fun j => ?_) h1
            have : ‖(φ j : ℂ) * c‖ ≤ ‖F z + (φ j : ℂ) * c‖ + ‖F z‖ := by
              calc ‖(φ j : ℂ) * c‖ = ‖(F z + (φ j : ℂ) * c) - F z‖ := by ring_nf
                _ ≤ ‖F z + (φ j : ℂ) * c‖ + ‖F z‖ := norm_sub_le _ _
            rw [norm_mul, Complex.norm_natCast] at this
            linarith
          simp_rw [← hiter_F] at hinf
          obtain ⟨j, hj1, hj2⟩ := (hbd.and (hinf.eventually_gt_atTop (‖F α‖ + 1))).exists
          linarith
    by_contra hnot
    rw [Metric.tendsto_atTop] at hnot
    push Not at hnot
    obtain ⟨ε, hε, hfreq⟩ := hnot
    let φ : ℕ → ℕ := Nat.rec (hfreq 0).choose (fun _ prev => (hfreq (prev + 1)).choose)
    have hφ_strict : StrictMono φ := strictMono_nat_of_lt_succ fun j =>
      Nat.lt_of_succ_le (hfreq (φ j + 1)).choose_spec.1
    have hφ_ge : ∀ j, ε ≤ dist (f^[φ j] z) w := fun j => by
      cases j with
      | zero => exact (hfreq 0).choose_spec.2
      | succ j => exact (hfreq (φ j + 1)).choose_spec.2
    obtain ⟨α, _, ψ, hψ, hα_tend⟩ := (isCompact_closedBall (0 : ℂ) 1).tendsto_subseq
      (x := fun j => f^[φ j] z) (fun j => ball_subset_closedBall (hiter_map (φ j) hz))
    have hα_eq : α = w := hlim_eq α (φ ∘ ψ) (hφ_strict.comp hψ) hα_tend
    rw [hα_eq] at hα_tend
    obtain ⟨N, hN⟩ := Metric.tendsto_atTop.mp hα_tend ε hε
    have hlt := hN N le_rfl
    dsimp only [Function.comp_apply] at hlt
    linarith [hφ_ge (ψ N)]
  -- Step 5: Upgrade pointwise convergence to locally uniform convergence using uniform Lipschitz bound
  refine ⟨w, hw_norm, ?_⟩
  rw [tendstoLocallyUniformlyOn_iff_forall_isCompact isOpen_ball]
  intro K hK_sub hK_comp
  rw [Metric.tendstoUniformlyOn_iff]
  intro ε hε
  -- Cover K by finitely many balls ball x δ_x with uniform Lipschitz constant
  let δf : ℂ → ℝ := fun x => (1 - ‖x‖) / 4
  have hδ_pos : ∀ x ∈ K, 0 < δf x := fun x hx => by
    dsimp [δf]; linarith [mem_ball_zero_iff.mp (hK_sub hx)]
  have hcover : K ⊆ ⋃ x ∈ K, ball x (min (δf x) (ε / 2 * (δf x / 2))) :=
    fun x hx => Set.mem_biUnion hx (mem_ball_self (lt_min (hδ_pos x hx) (by have := hδ_pos x hx; positivity)))
  obtain ⟨S, hS_sub, hS_fin, hS_cov⟩ := hK_comp.elim_finite_subcover_image
    (fun x _ => isOpen_ball) hcover
  have hfin_ev : ∀ᶠ n : ℕ in atTop, ∀ x ∈ hS_fin.toFinset, dist w (f^[n] x) < ε / 2 := by
    rw [Filter.eventually_all_finset]
    intro x hx
    have hxK : x ∈ K := hS_sub (hS_fin.mem_toFinset.mp hx)
    obtain ⟨N, hN⟩ := Metric.tendsto_atTop.mp (hpt x (hK_sub hxK)) (ε / 2) (by positivity)
    rw [Filter.eventually_atTop]
    exact ⟨N, fun n hn => by rw [dist_comm]; exact hN n hn⟩
  filter_upwards [hfin_ev] with n hn y hy
  obtain ⟨x, hxS, hy_ball⟩ := Set.mem_iUnion₂.mp (hS_cov hy)
  have hxK : x ∈ K := hS_sub hxS
  have hx_ev : dist w (f^[n] x) < ε / 2 := hn x (hS_fin.mem_toFinset.mpr hxS)
  have hdy : dist y x < min (δf x) (ε / 2 * (δf x / 2)) := mem_ball.mp hy_ball
  have hlip_xy : dist (f^[n] x) (f^[n] y) < ε / 2 := by
    have hsub : ‖x‖ + 2 * δf x ≤ 1 := by dsimp [δf]; linarith [mem_ball_zero_iff.mp (hK_sub hxK)]
    calc dist (f^[n] x) (f^[n] y)
        ≤ (2 / δf x) * dist x y :=
            hlip x (δf x) (hδ_pos x hxK) hsub n x (mem_ball_self (hδ_pos x hxK)) y
              (mem_ball.mpr (hdy.trans_le (min_le_left _ _)))
      _ < (2 / δf x) * (ε / 2 * (δf x / 2)) := by
            rw [dist_comm]
            exact mul_lt_mul_of_pos_left (hdy.trans_le (min_le_right _ _)) (by have := hδ_pos x hxK; positivity)
      _ = ε / 2 := by have := hδ_pos x hxK; field_simp [this.ne']
  linarith [dist_triangle w (f^[n] x) (f^[n] y)]
