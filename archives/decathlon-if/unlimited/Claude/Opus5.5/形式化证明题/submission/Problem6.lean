import Mathlib.Analysis.Complex.Basic
import Mathlib.Analysis.Normed.Module.FiniteDimension
import Mathlib.LinearAlgebra.Matrix.Rank
import Mathlib.LinearAlgebra.Projection
import Mathlib.LinearAlgebra.FreeModule.Finite.Matrix
import Mathlib.LinearAlgebra.Dual.Lemmas

open Module LinearMap Filter Topology

namespace P6

variable {V : Type*} [NormedAddCommGroup V] [NormedSpace ℂ V] [FiniteDimensional ℂ V]

lemma rank_increase (A B : V →ₗ[ℂ] V) (z : V) (hz : z ∉ range A)
    (hzt : ∀ t : ℂ, t ≠ 0 → z ∈ range (A + t • B)) :
    ∃ t : ℂ, t ≠ 0 ∧ finrank ℂ (range A) < finrank ℂ (range (A + t • B)) := by
  set r := finrank ℂ (range A)
  let b := Module.finBasis ℂ (range A)
  have hpre : ∀ i, ∃ v, A v = (b i : V) := fun i => (b i).2
  choose v hv using hpre
  let u : ℂ → Option (Fin r) → V := fun t o => Option.elim o z (fun i => A (v i) + t • B (v i))
  have hu0 : LinearIndependent ℂ (u 0) := by
    rw [linearIndependent_option]
    have hcomp : (u 0 ∘ (↑) : Fin r → V) = fun i => (b i : V) := by
      funext i
      simp [u, hv]
    rw [hcomp]
    constructor
    · exact b.linearIndependent.map' (range A).subtype (Submodule.ker_subtype _)
    · intro hmem
      apply hz
      have : Submodule.span ℂ (Set.range fun i => (b i : V)) ≤ range A := by
        rw [Submodule.span_le]
        rintro _ ⟨i, rfl⟩
        exact (b i).2
      exact this hmem
  have hcont : Continuous u := by
    apply continuous_pi
    intro o
    cases o with
    | none => exact continuous_const
    | some i => exact continuous_const.add (continuous_id.smul continuous_const)
  have hev : ∀ᶠ t in 𝓝 (0 : ℂ), LinearIndependent ℂ (u t) :=
    hcont.continuousAt.eventually hu0.eventually
  have hev2 : ∀ᶠ t in 𝓝[≠] (0 : ℂ), LinearIndependent ℂ (u t) ∧ t ≠ 0 :=
    (hev.filter_mono nhdsWithin_le_nhds).and (eventually_nhdsWithin_of_forall fun t ht => ht)
  obtain ⟨t, ht, htne⟩ := hev2.exists
  refine ⟨t, htne, ?_⟩
  have hle : Submodule.span ℂ (Set.range (u t)) ≤ range (A + t • B) := by
    rw [Submodule.span_le]
    rintro _ ⟨o, rfl⟩
    cases o with
    | none => exact hzt t htne
    | some i => exact ⟨v i, by simp [u]⟩
  have h1 := finrank_span_eq_card ht
  have h2 := Submodule.finrank_mono hle
  rw [h1, Fintype.card_option, Fintype.card_fin] at h2
  omega

lemma mem_range_of_smul (f : V →ₗ[ℂ] V) (y z : V) (s : ℂ) (hs : s ≠ 0) (h : f y = s • z) :
    z ∈ range f :=
  ⟨s⁻¹ • y, by rw [map_smul, h, smul_smul, inv_mul_cancel₀ hs, one_smul]⟩

lemma rn {W W' : Type*} [AddCommGroup W] [Module ℂ W] [FiniteDimensional ℂ W] [AddCommGroup W']
    [Module ℂ W'] (P : Submodule ℂ W) (f : W →ₗ[ℂ] W') :
    finrank ℂ (P.map f) + finrank ℂ ↥(P ⊓ LinearMap.ker f) = finrank ℂ P := by
  have h := LinearMap.finrank_range_add_finrank_ker (f.domRestrict P)
  rw [LinearMap.range_domRestrict, LinearMap.ker_domRestrict] at h
  rw [← h]
  congr 1
  have e : (LinearMap.ker f).comap P.subtype = (P ⊓ LinearMap.ker f).comap P.subtype := by
    rw [Submodule.comap_inf, Submodule.comap_subtype_self, top_inf_eq]
  rw [e]
  exact (Submodule.comapSubtypeEquivOfLe (inf_le_left : P ⊓ LinearMap.ker f ≤ P)).finrank_eq.symm

lemma arith6 (n r0 k u e q t t0 a b c : ℕ) (h1 : r0 + k = n) (h2 : r0 + u = n) (h3 : q + e = r0)
    (ha : a ≤ k * e) (hb : b ≤ q * u) (hc : c ≤ r0 * r0) (h4 : a + t0 = t) (h5 : b + c = t0) :
    t ≤ n * r0 ∧ (t = n * r0 → c = r0 * r0) := by
  have hk : k = u := by omega
  subst hk h1 h3 h4 h5
  constructor
  · nlinarith
  · intro h
    nlinarith

theorem main (T : Submodule ℂ (V →ₗ[ℂ] V)) (A0 : V →ₗ[ℂ] V) (hA0 : A0 ∈ T)
    (hmax : ∀ B ∈ T, finrank ℂ (range B) ≤ finrank ℂ (range A0)) :
    finrank ℂ T ≤ finrank ℂ V * finrank ℂ (range A0) ∧
    (finrank ℂ T = finrank ℂ V * finrank ℂ (range A0) →
      (∀ B ∈ T, range B ≤ range A0) ∨ (∀ B ∈ T, ker A0 ≤ ker B)) := by
  set R0 := range A0 with hR0
  set K0 := ker A0 with hK0
  set r0 := finrank ℂ R0 with hr0
  have key : ∀ B ∈ T, ∀ z, (∀ t : ℂ, t ≠ 0 → z ∈ range (A0 + t • B)) → z ∈ R0 := by
    intro B hB z hz
    by_contra hzR
    obtain ⟨t, ht, hlt⟩ := rank_increase A0 B z hzR hz
    have := hmax (A0 + t • B) (T.add_mem hA0 (T.smul_mem t hB))
    exact lt_irrefl _ (lt_of_lt_of_le hlt this)
  have C1 : ∀ B ∈ T, ∀ x ∈ K0, B x ∈ R0 := by
    intro B hB x hx
    rw [LinearMap.mem_ker] at hx
    apply key B hB
    intro t ht
    apply mem_range_of_smul _ x _ t ht
    simp only [LinearMap.add_apply, LinearMap.smul_apply, hx, zero_add]
  have C2 : ∀ B ∈ T, ∀ x ∈ K0, ∀ w, A0 w = B x → B w ∈ R0 := by
    intro B hB x hx w hw
    rw [LinearMap.mem_ker] at hx
    apply key B hB
    intro t ht
    apply mem_range_of_smul _ (x - t • w) _ (-(t ^ 2)) (by simpa using ht)
    simp only [LinearMap.add_apply, LinearMap.smul_apply, map_sub, map_smul, hx, hw]
    module
  have C3 : ∀ B ∈ T, ∀ x ∈ K0, ∀ w1 w2, A0 w1 = B x → A0 w2 = B w1 → B w2 ∈ R0 := by
    intro B hB x hx w1 w2 hw1 hw2
    rw [LinearMap.mem_ker] at hx
    apply key B hB
    intro t ht
    apply mem_range_of_smul _ (x - t • w1 + t ^ 2 • w2) _ (t ^ 3) (by simpa using ht)
    simp only [LinearMap.add_apply, LinearMap.smul_apply, map_sub, map_add, map_smul, hx, hw1, hw2]
    module
  obtain ⟨U2, hU2⟩ := Submodule.exists_isCompl R0
  obtain ⟨σ, hσ⟩ := (A0.rangeRestrict).exists_rightInverse_of_surjective (range_rangeRestrict A0)
  have hσ' : ∀ y : R0, A0 (σ y) = y := fun y => congrArg Subtype.val (LinearMap.congr_fun hσ y)
  let πR : V →ₗ[ℂ] R0 := Submodule.projectionOnto R0 U2 hU2
  let πU : V →ₗ[ℂ] U2 := Submodule.projectionOnto U2 R0 hU2.symm
  have hsplit : ∀ v : V, ((πR v : R0) : V) + ((πU v : U2) : V) = v :=
    Submodule.projection_add_projection_eq_self hU2
  have hπR : ∀ v ∈ R0, ((πR v : R0) : V) = v := fun v hv => by
    simp [πR, Submodule.projectionOnto_apply_of_mem_left hU2 hv]
  have hπU : ∀ v ∈ R0, πU v = 0 := fun v hv =>
    (Submodule.projectionOnto_apply_eq_zero_iff hU2.symm).2 hv
  let X : (V →ₗ[ℂ] V) →ₗ[ℂ] (K0 →ₗ[ℂ] R0) :=
    { toFun := fun B => πR ∘ₗ B ∘ₗ K0.subtype
      map_add' := by intro B1 B2; ext; simp
      map_smul' := by intro c B; ext; simp }
  let Y : (V →ₗ[ℂ] V) →ₗ[ℂ] (R0 →ₗ[ℂ] U2) :=
    { toFun := fun B => πU ∘ₗ B ∘ₗ σ
      map_add' := by intro B1 B2; ext; simp
      map_smul' := by intro c B; ext; simp }
  let M : (V →ₗ[ℂ] V) →ₗ[ℂ] (R0 →ₗ[ℂ] R0) :=
    { toFun := fun B => πR ∘ₗ B ∘ₗ σ
      map_add' := by intro B1 B2; ext; simp
      map_smul' := by intro c B; ext; simp }
  have hX : ∀ B ∈ T, ∀ x : K0, ((X B x : R0) : V) = B x := by
    intro B hB x
    exact hπR _ (C1 B hB x x.2)
  have hYX : ∀ B ∈ T, Y B ∘ₗ X B = 0 := by
    intro B hB
    ext x
    show ((πU (B (σ (X B x))) : U2) : V) = 0
    have hw : A0 (σ (X B x)) = B x := by rw [hσ', hX B hB]
    rw [hπU _ (C2 B hB x x.2 _ hw)]
    rfl
  have hYMX : ∀ B ∈ T, Y B ∘ₗ M B ∘ₗ X B = 0 := by
    intro B hB
    ext x
    show ((πU (B (σ (πR (B (σ (X B x)))))) : U2) : V) = 0
    have hw1 : A0 (σ (X B x)) = B x := by rw [hσ', hX B hB]
    have hmem := C2 B hB x x.2 _ hw1
    have hw2 : A0 (σ (πR (B (σ (X B x))))) = B (σ (X B x)) := by rw [hσ', hπR _ hmem]
    rw [hπU _ (C3 B hB x x.2 _ _ hw1 hw2)]
    rfl
  have hinj : ∀ B ∈ T, X B = 0 → Y B = 0 → M B = 0 → B = 0 := by
    intro B hB h1 h2 h3
    ext v
    have hk : v - σ (A0.rangeRestrict v) ∈ K0 := by
      rw [LinearMap.mem_ker, map_sub, hσ']
      simp
    have e1 : B (v - σ (A0.rangeRestrict v)) = 0 := by
      rw [← hX B hB ⟨_, hk⟩, h1]
      rfl
    have e2 : B (σ (A0.rangeRestrict v)) = 0 := by
      rw [← hsplit (B (σ (A0.rangeRestrict v)))]
      have a1 : πR (B (σ (A0.rangeRestrict v))) = M B (A0.rangeRestrict v) := rfl
      have a2 : πU (B (σ (A0.rangeRestrict v))) = Y B (A0.rangeRestrict v) := rfl
      rw [a1, a2, h2, h3]
      simp
    have : v = (v - σ (A0.rangeRestrict v)) + σ (A0.rangeRestrict v) := by abel
    rw [this, map_add, e1, e2, add_zero]
    rfl
  have hpol : ∀ B ∈ T, ∀ B' ∈ T, X B = 0 → Y B ∘ₗ X B' = 0 := by
    intro B hB B' hB' hXB
    ext x
    have h1 := LinearMap.congr_fun (hYX (B + B') (T.add_mem hB hB')) x
    have h3 := LinearMap.congr_fun (hYX B' hB') x
    simp only [LinearMap.comp_apply, map_add, LinearMap.add_apply, LinearMap.zero_apply,
      hXB] at h1 h3 ⊢
    rw [h3] at h1
    simpa using h1
  let T0 : Submodule ℂ (V →ₗ[ℂ] V) := T ⊓ LinearMap.ker X
  let T00 : Submodule ℂ (V →ₗ[ℂ] V) := T0 ⊓ LinearMap.ker Y
  let Φ3 : T00 →ₗ[ℂ] (R0 →ₗ[ℂ] R0) := M.domRestrict T00
  have hT00 : ∀ B ∈ T00, B ∈ T ∧ X B = 0 ∧ Y B = 0 := by
    intro B hB
    simp only [T00, T0, Submodule.mem_inf, LinearMap.mem_ker] at hB
    exact ⟨hB.1.1, hB.1.2, hB.2⟩
  have hΦ3 : Function.Injective Φ3 := by
    rw [injective_iff_map_eq_zero]
    intro B hB
    obtain ⟨h1, h2, h3⟩ := hT00 B.1 B.2
    exact Subtype.ext (hinj B.1 h1 h2 h3 hB)
  let E : Submodule ℂ R0 := ⨆ B : T, LinearMap.range (X B)
  have hE1 : ∀ B ∈ T, LinearMap.range (X B) ≤ E := fun B hB =>
    le_iSup (fun B : T => LinearMap.range (X B)) ⟨B, hB⟩
  have hE2 : ∀ B ∈ T0, E ≤ LinearMap.ker (Y B) := by
    intro B hB
    simp only [T0, Submodule.mem_inf, LinearMap.mem_ker] at hB
    apply iSup_le
    intro B'
    rw [LinearMap.range_le_ker_iff]
    exact hpol B hB.1 B'.1 B'.2 hB.2
  let G1 : (K0 →ₗ[ℂ] E) →ₗ[ℂ] (K0 →ₗ[ℂ] R0) :=
    { toFun := fun g => E.subtype ∘ₗ g
      map_add' := by intro g1 g2; ext; simp
      map_smul' := by intro c g; ext; simp }
  let G2 : (R0 ⧸ E →ₗ[ℂ] U2) →ₗ[ℂ] (R0 →ₗ[ℂ] U2) :=
    { toFun := fun g => g ∘ₗ E.mkQ
      map_add' := by intro g1 g2; ext; simp
      map_smul' := by intro c g; ext; simp }
  have hb1 : finrank ℂ (T.map X) ≤ finrank ℂ K0 * finrank ℂ E := by
    have hle : T.map X ≤ LinearMap.range G1 := by
      rintro _ ⟨B, hB, rfl⟩
      refine ⟨LinearMap.codRestrict E (X B) (fun x => hE1 B hB (LinearMap.mem_range_self _ x)), ?_⟩
      ext x
      rfl
    calc finrank ℂ (T.map X) ≤ finrank ℂ (LinearMap.range G1) := Submodule.finrank_mono hle
      _ ≤ finrank ℂ (K0 →ₗ[ℂ] E) := LinearMap.finrank_range_le G1
      _ = finrank ℂ K0 * finrank ℂ E := Module.finrank_linearMap ℂ ℂ K0 E
  have hb2 : finrank ℂ (T0.map Y) ≤ finrank ℂ (R0 ⧸ E) * finrank ℂ U2 := by
    have hle : T0.map Y ≤ LinearMap.range G2 := by
      rintro _ ⟨B, hB, rfl⟩
      refine ⟨E.liftQ (Y B) (hE2 B hB), ?_⟩
      ext x
      rfl
    calc finrank ℂ (T0.map Y) ≤ finrank ℂ (LinearMap.range G2) := Submodule.finrank_mono hle
      _ ≤ finrank ℂ (R0 ⧸ E →ₗ[ℂ] U2) := LinearMap.finrank_range_le G2
      _ = finrank ℂ (R0 ⧸ E) * finrank ℂ U2 := Module.finrank_linearMap ℂ ℂ (R0 ⧸ E) U2
  have hb3 : finrank ℂ T00 ≤ r0 * r0 := by
    calc finrank ℂ T00 ≤ finrank ℂ (R0 →ₗ[ℂ] R0) := LinearMap.finrank_le_finrank_of_injective hΦ3
      _ = r0 * r0 := Module.finrank_linearMap ℂ ℂ R0 R0
  have hd1 := LinearMap.finrank_range_add_finrank_ker A0
  have hd2 := Submodule.finrank_add_eq_of_isCompl hU2
  have hd3 := Submodule.finrank_quotient_add_finrank E
  have hd4 := rn T X
  have hd5 := rn T0 Y
  have har := arith6 (finrank ℂ V) r0 (finrank ℂ K0) (finrank ℂ U2) (finrank ℂ E)
    (finrank ℂ (R0 ⧸ E)) (finrank ℂ T) (finrank ℂ T0) (finrank ℂ (T.map X)) (finrank ℂ (T0.map Y))
    (finrank ℂ T00) hd1 hd2 hd3 hb1 hb2 hb3 hd4 hd5
  refine ⟨har.1, fun hT => ?_⟩
  have hc := har.2 hT
  have hsurj : Function.Surjective Φ3 :=
    (LinearMap.injective_iff_surjective_of_finrank_eq_finrank
      (by rw [hc, Module.finrank_linearMap])).1 hΦ3
  have hsurj' : ∀ N : R0 →ₗ[ℂ] R0, ∃ B' ∈ T, X B' = 0 ∧ Y B' = 0 ∧ M B' = N := by
    intro N
    obtain ⟨B, hB⟩ := hsurj N
    obtain ⟨h1, h2, h3⟩ := hT00 B.1 B.2
    exact ⟨B.1, h1, h2, h3, hB⟩
  have hdich : ∀ B ∈ T, X B = 0 ∨ Y B = 0 := by
    intro B hB
    by_contra hcon
    push Not at hcon
    obtain ⟨hXne, hYne⟩ := hcon
    obtain ⟨x, hx⟩ : ∃ x, X B x ≠ 0 := by
      by_contra h
      push Not at h
      exact hXne (LinearMap.ext h)
    obtain ⟨u, hu⟩ : ∃ u, Y B u ≠ 0 := by
      by_contra h
      push Not at h
      exact hYne (LinearMap.ext h)
    obtain ⟨φ, hφ⟩ : ∃ φ : Module.Dual ℂ R0, φ (X B x) ≠ 0 := by
      by_contra h
      push Not at h
      exact hx ((Module.forall_dual_apply_eq_zero_iff ℂ (X B x)).1 h)
    let N : R0 →ₗ[ℂ] R0 := (φ (X B x))⁻¹ • φ.smulRight u
    have hN : N (X B x) = u := by
      simp only [N, LinearMap.smul_apply, LinearMap.smulRight_apply, smul_smul,
        inv_mul_cancel₀ hφ, one_smul]
    obtain ⟨B', hB', h1, h2, h3⟩ := hsurj' N
    have e := LinearMap.congr_fun (hYMX (B + B') (T.add_mem hB hB')) x
    have e0 := LinearMap.congr_fun (hYMX B hB) x
    simp only [map_add, h1, h2, h3, add_zero, LinearMap.comp_apply, LinearMap.add_apply,
      LinearMap.zero_apply] at e e0
    rw [e0, zero_add, hN] at e
    exact hu e
  have hall : (∀ B ∈ T, X B = 0) ∨ (∀ B ∈ T, Y B = 0) := by
    by_contra hcon
    push Not at hcon
    obtain ⟨⟨B1, hB1, hX1⟩, ⟨B2, hB2, hY2⟩⟩ := hcon
    have hY1 : Y B1 = 0 := (hdich B1 hB1).resolve_left hX1
    have hX2 : X B2 = 0 := (hdich B2 hB2).resolve_right hY2
    rcases hdich (B1 + B2) (T.add_mem hB1 hB2) with h | h
    · rw [map_add, hX2, add_zero] at h
      exact hX1 h
    · rw [map_add, hY1, zero_add] at h
      exact hY2 h
  rcases hall with h | h
  · right
    intro B hB x hx
    rw [LinearMap.mem_ker]
    have := hX B hB ⟨x, hx⟩
    rw [h B hB] at this
    simpa using this.symm
  · left
    rintro B hB _ ⟨v, rfl⟩
    have hk : v - σ (A0.rangeRestrict v) ∈ K0 := by
      rw [LinearMap.mem_ker, map_sub, hσ']
      simp
    have e1 : B (v - σ (A0.rangeRestrict v)) ∈ R0 := C1 B hB _ hk
    have e2 : B (σ (A0.rangeRestrict v)) ∈ R0 := by
      rw [← hsplit (B (σ (A0.rangeRestrict v)))]
      have a2 : πU (B (σ (A0.rangeRestrict v))) = Y B (A0.rangeRestrict v) := rfl
      rw [a2, h B hB]
      simp
    have : v = (v - σ (A0.rangeRestrict v)) + σ (A0.rangeRestrict v) := by abel
    rw [this, map_add]
    exact R0.add_mem e1 e2

end P6

theorem problem6 (n r : ℕ) (hr : r ≤ n)
    (S : Submodule ℂ (Matrix (Fin n) (Fin n) ℂ))
    (hS : ∀ A ∈ S, A.rank ≤ r) :
    Module.finrank ℂ S ≤ n * r ∧ (Module.finrank ℂ S = n * r →
      (∃ U : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ U = r ∧
        ∀ A ∈ S, LinearMap.range A.mulVecLin ≤ U) ∨
      (∃ W : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ W = n - r ∧
        ∀ A ∈ S, W ≤ LinearMap.ker A.mulVecLin)) := by
  classical
  let P : ℕ → Prop := fun k => ∃ A ∈ S, A.rank = k
  have hP0 : P 0 := ⟨0, S.zero_mem, Matrix.rank_zero⟩
  have hr0 : P (Nat.findGreatest P r) := Nat.findGreatest_spec (Nat.zero_le r) hP0
  have hr0le : Nat.findGreatest P r ≤ r := Nat.findGreatest_le r
  have hmax : ∀ A ∈ S, A.rank ≤ Nat.findGreatest P r :=
    fun A hA => Nat.le_findGreatest (hS A hA) ⟨A, hA, rfl⟩
  obtain ⟨A0, hA0S, hA0r⟩ := hr0
  set r0 := Nat.findGreatest P r with hr0def
  let T : Submodule ℂ ((Fin n → ℂ) →ₗ[ℂ] (Fin n → ℂ)) :=
    S.map (Matrix.toLin' : Matrix (Fin n) (Fin n) ℂ ≃ₗ[ℂ] _).toLinearMap
  have hTdim : Module.finrank ℂ T = Module.finrank ℂ S := LinearEquiv.finrank_map_eq _ S
  have hmemT : ∀ B ∈ T, ∃ A ∈ S, B = A.mulVecLin := by
    rintro B ⟨A, hA, rfl⟩
    exact ⟨A, hA, Matrix.toLin'_apply' A⟩
  have hinT : ∀ A ∈ S, A.mulVecLin ∈ T := fun A hA => ⟨A, hA, Matrix.toLin'_apply' A⟩
  have hrank : ∀ A : Matrix (Fin n) (Fin n) ℂ,
      Module.finrank ℂ (LinearMap.range A.mulVecLin) = A.rank := fun A => rfl
  have hmaxT : ∀ B ∈ T, Module.finrank ℂ (LinearMap.range B) ≤
      Module.finrank ℂ (LinearMap.range A0.mulVecLin) := by
    intro B hB
    obtain ⟨A, hA, rfl⟩ := hmemT B hB
    rw [hrank, hrank, hA0r]
    exact hmax A hA
  obtain ⟨h1, h2⟩ := P6.main T A0.mulVecLin (hinT A0 hA0S) hmaxT
  rw [hTdim, hrank, hA0r, Module.finrank_fin_fun] at h1 h2
  refine ⟨h1.trans (Nat.mul_le_mul_left n hr0le), fun hSdim => ?_⟩
  rcases Nat.eq_zero_or_pos n with hn | hn
  · left
    subst hn
    have hr' : r = 0 := by omega
    refine ⟨⊥, by simp [hr'], fun A _ => ?_⟩
    intro v _
    rw [Submodule.mem_bot]
    funext i
    exact Fin.elim0 i
  · have hrr : r0 = r := by
      have h3 : n * r ≤ n * r0 := hSdim ▸ h1
      have := Nat.le_of_mul_le_mul_left h3 hn
      omega
    rcases h2 (by rw [hSdim, hrr]) with h | h
    · left
      refine ⟨LinearMap.range A0.mulVecLin, by rw [hrank, hA0r, hrr], fun A hA => h _ (hinT A hA)⟩
    · right
      refine ⟨LinearMap.ker A0.mulVecLin, ?_, fun A hA => h _ (hinT A hA)⟩
      have := LinearMap.finrank_range_add_finrank_ker A0.mulVecLin
      rw [hrank, hA0r, Module.finrank_fin_fun] at this
      omega
