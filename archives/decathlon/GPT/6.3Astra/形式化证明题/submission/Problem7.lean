import Mathlib.Analysis.Complex.Schwarz
import Mathlib.Tactic

open Metric Set Filter Complex
open scoped Topology ComplexConjugate

local notation "D" => ball (0 : ℂ) 1
private lemma dn {z : ℂ} : z ∈ D ↔ ‖z‖ < 1 := by simp [mem_ball]

private lemma gap {z : ℂ} (h : z ∈ D) : 0 < 1 - ‖z‖^2 := by
  have := dn.mp h
  nlinarith [norm_nonneg z]

private lemma ident (a z : ℂ) :
    ‖1 - conj a * z‖^2 - ‖a-z‖^2 = (1-‖a‖^2)*(1-‖z‖^2) := by
  simp only [Complex.sq_norm,normSq_sub,normSq_mul,normSq_conj,normSq_one,one_mul]
  simp [normSq_apply]
  <;> ring

private lemma den {a z : ℂ} (ha : a ∈ D) (hz : z ∈ D) : 1 - conj a * z ≠ 0 := by
  intro h
  have i := ident a z
  rw [h,norm_zero] at i
  nlinarith [mul_pos (gap ha) (gap hz), sq_nonneg ‖a-z‖]

private noncomputable def mob (a z : ℂ) := (a-z)/(1-conj a*z)

private lemma mobD {a : ℂ} (ha : a ∈ D) : DifferentiableOn ℂ (mob a) D := by
  unfold mob
  apply DifferentiableOn.div _ _ (fun z hz => den ha hz) <;> fun_prop

private lemma mobM {a : ℂ} (ha : a ∈ D) : MapsTo (mob a) D D := by
  intro z hz
  rw [dn,mob,norm_div, div_lt_iff₀ (norm_pos_iff.mpr (den ha hz)), one_mul]
  nlinarith [ident a z, mul_pos (gap ha) (gap hz),norm_nonneg (a-z),norm_nonneg (1-conj a*z)]

private lemma pick {f : ℂ → ℂ} (hf : DifferentiableOn ℂ f D) (hm : MapsTo f D D)
    {a z : ℂ} (ha : a ∈ D) (hz : z ∈ D) :
    ‖f a - f z‖ / ‖1 - conj (f a)*f z‖ ≤ ‖a-z‖ / ‖1 - conj a*z‖ := by
  have di := (mobD (hm ha)).comp (hf.comp (mobD ha) (mobM ha)) (hm.comp (mobM ha))
  have mp := (mobM (hm ha)).comp (hm.comp (mobM ha))
  have e : mob a (mob a z) = z := by
    have d := den ha hz
    have d' := den ha (mobM ha hz)
    rw [mob, div_eq_iff d', mob]
    linear_combination -(div_mul_cancel₀ (a-z) d)
  have h := norm_le_norm_of_mapsTo_ball di (mp.mono_right ball_subset_closedBall)
    (by simp [mob]) (dn.mp (mobM ha hz))
  simp only [Function.comp_apply,e] at h
  simpa only [mob,norm_div] using h

variable {f : ℂ → ℂ}

private lemma approxFix (hf : DifferentiableOn ℂ f D) (hm : MapsTo f D D)
    {r : ℝ} (hr : 0 < r) (hl : r < 1) :
    ∃ z ∈ D, z = (r:ℂ)^2 * f z := by
  by_contra! hn
  let g (z : ℂ) := (r:ℂ)^2 * f z
  let G (z : ℂ) := (r*z - g z)/(z-g z)
  have sub : closure (ball (0:ℂ) r) ⊆ D := by
    rw [closure_ball _ hr.ne']; exact closedBall_subset_ball hl
  have d : DifferentiableOn ℂ G (closure (ball 0 r)) := by
    have dg : DifferentiableOn ℂ g (closure (ball 0 r)) :=
      (differentiableOn_const _).mul (hf.mono sub)
    exact (((differentiableOn_const (r:ℂ)).mul differentiableOn_id).sub dg).div
      (differentiableOn_id.sub dg) (fun z hz => sub_ne_zero.mpr (hn z (sub hz)))
  have o := mem_ball_self (x := (0:ℂ)) hr
  obtain ⟨z,hz,hh⟩ := exists_mem_frontier_isMaxOn_norm isBounded_ball ⟨_,o⟩ d.diffContOnCl
  have hz' := sub (frontier_subset_closure hz)
  rw [frontier_ball _ hr.ne', mem_sphere,dist_zero_right] at hz
  have go : G 0 = 1 := by
    have ne : 0 - g 0 ≠ 0 := sub_ne_zero.mpr (hn 0 (sub (subset_closure o)))
    unfold G
    rw [mul_zero,div_self ne]
  have ge : ‖G 0‖ ≤ ‖G z‖ := hh (subset_closure o)
  rw [go,norm_one] at ge
  unfold G at ge
  rw [norm_div,le_div_iff₀ (norm_pos_iff.mpr (sub_ne_zero.mpr (hn z hz'))),one_mul] at ge
  change ‖z-g z‖ ≤ ‖r*z -g z‖ at ge
  have sq := pow_le_pow_left₀ (norm_nonneg _) ge 2
  simp only [Complex.sq_norm,normSq_sub,normSq_mul,normSq_ofReal, mul_assoc, show ∀ x : ℂ, ((r:ℂ)*x).re = r*x.re by simp] at sq
  have l := re_le_norm (z * conj (g z))
  rw [norm_mul,norm_conj,hz] at l
  have gg : ‖g z‖ < r*r := by
    unfold g
    rw [norm_mul,norm_pow,norm_real,Real.norm_of_nonneg hr.le,pow_two]
    exact mul_lt_of_lt_one_right (by positivity) (dn.mp (hm hz'))
  rw [normSq_eq_norm_sq z,hz] at sq
  have lc : (z * conj (g z)).re < r*(r*r) := l.trans_lt (by gcongr)
  nlinarith only [sq,mul_pos (sub_pos.mpr hl) (sub_pos.mpr lc),
    mul_pos (sq_pos_of_ne_zero hr.ne') (sq_pos_of_ne_zero (sub_ne_zero.mpr hl.ne))]

private lemma julia (hf : DifferentiableOn ℂ f D) (hm : MapsTo f D D)
    (hfix : ∀ z ∈ D, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧ ∀ z ∈ D, ‖w-f z‖^2*(1-‖z‖^2) ≤ ‖w-z‖^2*(1-‖f z‖^2) := by
  obtain ⟨r,_,hr,tr⟩ := exists_seq_strictMono_tendsto' (show (0:ℝ) < 1 by norm_num)
  choose a ha ea using fun n => approxFix hf hm (hr n).1 (hr n).2
  obtain ⟨w,hw,s,hs,tw⟩ := (isCompact_closedBall (0:ℂ) 1).tendsto_subseq
    (x := a) (fun n => ball_subset_closedBall (ha n))
  have tf : Tendsto (fun n => f (a (s n))) atTop (𝓝 w) := by
    have t := tw.div (((tr.comp hs.tendsto_atTop).ofReal).pow 2) (by simp)
    simp only [ofReal_one,one_pow,div_one] at t
    refine Tendsto.congr' (Eventually.of_forall (fun n => ?_)) t
    change a (s n) / (r (s n) : ℂ)^2 = _
    rw [ea (s n),mul_div_cancel_left₀ _ (pow_ne_zero _ (ofReal_ne_zero.mpr (hr _).1.ne'))]
  rw [mem_closedBall,dist_zero_right] at hw
  refine ⟨w,hw.eq_or_lt.resolve_right ?_,?_⟩
  · intro h
    have c := hf.continuousOn.continuousAt (isOpen_ball.mem_nhds (dn.mpr h))
    exact hfix w (dn.mpr h) (tendsto_nhds_unique (c.tendsto.comp tw) tf)
  intro z hz
  apply le_of_tendsto_of_tendsto'
    (((tf.sub (tendsto_const_nhds (x := f z))).norm.pow 2).mul_const _)
    (((tw.sub (tendsto_const_nhds (x := z))).norm.pow 2).mul_const _)
  intro n
  let i := s n
  change ‖f (a i)-f z‖^2*(1-‖z‖^2) ≤ ‖a i-z‖^2*(1-‖f z‖^2)
  have h := (div_le_div_iff₀ (norm_pos_iff.mpr (den (hm (ha i)) (hm hz)))
    (norm_pos_iff.mpr (den (ha i) hz))).mp (pick hf hm (ha i) hz)
  have b := pow_le_pow_left₀ (by positivity) h 2
  rw [mul_pow,mul_pow] at b
  have le : ‖a i‖ ≤ ‖f (a i)‖ := by
    conv_lhs => rw [ea i,norm_mul,norm_pow,norm_real,Real.norm_of_nonneg (hr i).1.le]
    exact mul_le_of_le_one_left (norm_nonneg _) (by nlinarith [(hr i).1,(hr i).2])
  apply le_of_mul_le_mul_left _ (gap (ha i))
  have k := mul_le_mul_of_nonneg_right
    (sub_le_sub_left (pow_le_pow_left₀ (norm_nonneg _) le 2) 1)
    (mul_nonneg (sq_nonneg ‖a i-z‖) (gap (hm hz)).le)
  linear_combination b + k + ‖a i-z‖^2 * ident (f (a i)) (f z) - ‖f (a i)-f z‖^2 * ident (a i) z

private lemma rigidity {h : ℂ → ℂ} (hd : DifferentiableOn ℂ h D)
    (nn : ∀ z ∈ D, 0 ≤ (h z).re) {c : ℂ} (hc : c ∈ D) (he : (h c).re = 0) :
    ∀ z ∈ D, h z = h c := by
  let G (z : ℂ) := (1 + (h z - h c))⁻¹
  have l (z) (hz : z ∈ D) : 1 ≤ ‖1+(h z-h c)‖ := by
    apply le_trans _ (re_le_norm _)
    simpa [he] using nn z hz
  have dg : DifferentiableOn ℂ G D :=
    ((differentiableOn_const _).add (hd.sub (differentiableOn_const _))).inv
      (fun z hz => norm_pos_iff.mp (lt_of_lt_of_le zero_lt_one (l z hz)))
  have eq : G c = 1 := by simp [G]
  have max : IsMaxOn (norm ∘ G) D c := by
    intro z hz
    change ‖G z‖ ≤ ‖G c‖
    rw [eq,norm_one]
    unfold G
    rw [norm_inv]
    exact inv_le_one_of_one_le₀ (l z hz)
  intro z hz
  have k : G z = G c := eqOn_of_isPreconnected_of_isMaxOn_norm
    (convex_ball _ _).isPreconnected isOpen_ball dg hc max hz
  simpa [G,sub_eq_zero] using k

private lemma orbit (hf : DifferentiableOn ℂ f D) (hm : MapsTo f D D)
    (hfix : ∀ z ∈ D, f z ≠ z) {w : ℂ} (hw : ‖w‖ = 1)
    (j : ∀ z ∈ D, ‖w-f z‖^2*(1-‖z‖^2) ≤ ‖w-z‖^2*(1-‖f z‖^2)) :
    Tendsto (fun n : ℕ => f^[n] 0) atTop (𝓝 w) := by
  let g (z : ℂ) := (w+z)/(w-z)
  have den' (z) (hz : z ∈ D) : w-z ≠ 0 := sub_ne_zero.mpr (by
    rintro rfl; exact (dn.mp hz).ne hw)
  have val (z) : (g z).re = (1-‖z‖^2)/‖w-z‖^2 := by
    have h : w.re*w.re+w.im*w.im = 1 := by
      rw [← normSq_apply, normSq_eq_norm_sq,hw]; norm_num
    simp only [g,div_re,add_re,sub_re,add_im,sub_im,← add_div,Complex.sq_norm]
    congr 1
    rw [normSq_apply]
    linarith
  have dg : DifferentiableOn ℂ g D := by
    unfold g
    apply DifferentiableOn.div _ _ den' <;> fun_prop
  have inc (z) (hz : z ∈ D) : (g z).re ≤ (g (f z)).re := by
    rw [val,val, div_le_div_iff₀ (pow_pos (norm_pos_iff.mpr (den' z hz)) _)
      (pow_pos (norm_pos_iff.mpr (den' _ (hm hz))) _),mul_comm,mul_comm _ (‖w-z‖^2)]
    exact j z hz
  let a (n : ℕ) := f^[n] 0
  have ha (n) : a n ∈ D := hm.iterate n (mem_ball_self one_pos)
  have succ (n) : a (n+1) = f (a n) := Function.iterate_succ_apply' _ _ _
  have mono : Monotone (fun n => (g (a n)).re) :=
    monotone_nat_of_le_succ (fun n => by rw [succ]; exact inc _ (ha n))
  apply (isCompact_closedBall (0:ℂ) 1).tendsto_nhds_of_unique_mapClusterPt
    (Eventually.of_forall fun n => ball_subset_closedBall (ha n))
  intro c hc cl
  by_contra ne
  obtain ⟨s,hs,ts⟩ := cl.tendsto_subseq
  change Tendsto (a ∘ s) atTop (𝓝 c) at ts
  have gc : ContinuousAt g c := by
    unfold g; fun_prop (disch := exact sub_ne_zero.mpr (Ne.symm ne))
  have tg := gc.tendsto.comp ts
  have tr := continuous_re.continuousAt.tendsto.comp tg
  have d : c ∈ D := by
    have l : 1 ≤ (g c).re := by
      apply ge_of_tendsto tr
      apply Eventually.of_forall
      intro n
      have k := mono (Nat.zero_le (s n))
      simpa [a,g,show w ≠ 0 from norm_pos_iff.mp (hw.symm ▸ one_pos)] using k
    rw [val] at l
    have := (le_div_iff₀ (pow_pos (norm_pos_iff.mpr (sub_ne_zero.mpr (Ne.symm ne))) 2)).mp l
    have := pow_pos (norm_pos_iff.mpr (sub_ne_zero.mpr (Ne.symm ne))) 2
    rw [dn]; nlinarith
  have tf := (dg.continuousOn.continuousAt (isOpen_ball.mem_nhds (hm d))).tendsto.comp
    ((hf.continuousOn.continuousAt (isOpen_ball.mem_nhds d)).tendsto.comp ts)
  have le : (g (f c)).re ≤ (g c).re := by
    apply le_of_tendsto_of_tendsto' (continuous_re.continuousAt.tendsto.comp tf)
      (tr.comp (tendsto_add_atTop_nat 1))
    intro n
    change (g (f (a (s n)))).re ≤ (g (a (s (n+1)))).re
    rw [← succ]
    exact mono (hs (Nat.lt_succ_self n))
  let b := g (f c) - g c
  have nz : b ≠ 0 := by
    intro e
    have k := (div_eq_div_iff (den' _ (hm d)) (den' _ d)).mp (sub_eq_zero.mp e)
    apply hfix c d
    have wn : w ≠ 0 := norm_pos_iff.mp (by rw [hw]; norm_num)
    exact sub_eq_zero.mp ((mul_eq_zero.mp (show 2*w*(f c-c) = 0 by
      linear_combination k)).resolve_left (by simp [wn]))
  have const := rigidity ((dg.comp hf hm).sub dg)
    (fun z hz => sub_nonneg.mpr (inc z hz)) d (sub_eq_zero.mpr (le.antisymm (inc c d)))
  have form (n) : g (a n) - g (a 0) = (n : ℂ)*b := by
    induction n with
    | zero => simp
    | succ n ih =>
      rw [succ,Nat.cast_succ]
      have h : g (f (a n)) - g (a n) = b := const _ (ha n)
      linear_combination h + ih
  have diverge := (tendsto_natCast_atTop_atTop.comp hs.tendsto_atTop).atTop_mul_const
    (norm_pos_iff.mpr nz)
  have t := (tg.sub_const (g (a 0))).norm
  simp only [Function.comp_apply,form,norm_mul,Complex.norm_natCast] at t
  exact not_tendsto_atTop_of_tendsto_nhds t diverge

private lemma near {u v : ℂ} {r : ℝ} (hr : 0 ≤ r) (lr : r < 1)
    (hu : u ∈ D) (hv : v ∈ D)
    (h : ‖u-v‖ / ‖1-conj u*v‖ ≤ r) :
    ‖u-v‖ ≤ r*(1-‖u‖^2)/(1-r) := by
  have k := (div_le_iff₀ (norm_pos_iff.mpr (den hu hv))).mp h
  have eq : 1-conj u*v = (1-(normSq u : ℂ)) + conj u*(u-v) := by
    rw [← mul_conj]; ring
  have l := norm_add_le (1-(normSq u : ℂ)) (conj u*(u-v))
  rw [← eq, norm_mul, norm_conj,← ofReal_one, ← ofReal_sub, norm_real, Real.norm_eq_abs,
    normSq_eq_norm_sq, abs_of_pos (gap hu),ofReal_one] at l
  rw [le_div_iff₀ (sub_pos.mpr lr)]
  have m := mul_le_of_le_one_left (norm_nonneg (u-v)) (dn.mp hu).le
  linarith only [k,mul_le_mul_of_nonneg_left l hr,mul_le_mul_of_nonneg_left m hr]

theorem problem7 (f : ℂ → ℂ)
    (hf : DifferentiableOn ℂ f (Metric.ball 0 1))
    (hm : Set.MapsTo f (Metric.ball 0 1) (Metric.ball 0 1))
    (hfix : ∀ z ∈ Metric.ball (0 : ℂ) 1, f z ≠ z) :
    ∃ w : ℂ, ‖w‖ = 1 ∧
      TendstoLocallyUniformlyOn (fun n : ℕ => f^[n]) (fun _ => w)
        Filter.atTop (Metric.ball 0 1) := by
  obtain ⟨w,hw,j⟩ := julia hf hm hfix
  have t := orbit hf hm hfix hw j
  refine ⟨w,hw,?_⟩
  rw [tendstoLocallyUniformlyOn_iff_forall_isCompact isOpen_ball]
  intro K sub compact
  rw [Metric.tendstoUniformlyOn_iff]
  intro ε ep
  rcases K.eq_empty_or_nonempty with rfl|ne
  · simp
  obtain ⟨y,hy,max⟩ := compact.exists_isMaxOn ne continuous_norm.continuousOn
  let r := ‖y‖
  have lr : r < 1 := dn.mp (sub hy)
  have t' := (tendsto_const_nhds (x := w) |>.dist t).add
    (((tendsto_const_nhds (x := 1) |>.sub (t.norm.pow 2)).const_mul r).div_const (1-r))
  simp [hw] at t'
  filter_upwards [t'.eventually (gt_mem_nhds ep)] with n hn
  intro x hx
  have l := pick (hf.iterate hm n) (hm.iterate n) (mem_ball_self one_pos) (sub hx)
  have p := near (norm_nonneg y) lr (hm.iterate n (mem_ball_self one_pos))
    (hm.iterate n (sub hx)) (l.trans (by simpa using (show ‖x‖ ≤ r from max hx)))
  rw [← dist_eq_norm] at p
  exact lt_of_le_of_lt ((dist_triangle w _ _).trans (add_le_add le_rfl p)) hn

#print axioms problem7