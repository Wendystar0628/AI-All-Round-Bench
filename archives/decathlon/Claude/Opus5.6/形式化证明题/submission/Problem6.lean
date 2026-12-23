import Mathlib.Tactic
import Mathlib.LinearAlgebra.Matrix.Rank
import Mathlib.LinearAlgebra.Matrix.ToLin
import Mathlib.LinearAlgebra.Matrix.Trace
import Mathlib.LinearAlgebra.Dual.Lemmas
import Mathlib.LinearAlgebra.FiniteDimensional.Lemmas
import Mathlib.LinearAlgebra.Basis.Prod
import Mathlib.LinearAlgebra.Projection
import Mathlib.LinearAlgebra.Matrix.Transvection
import Mathlib.LinearAlgebra.Matrix.NonsingularInverse
import Mathlib.Analysis.Normed.Module.FiniteDimension
import Mathlib.Analysis.Complex.Basic
import Mathlib.Topology.Instances.Matrix

namespace P6
open Matrix Module Topology

variable {r m : ℕ}

lemma perturb (T : Submodule ℂ (Matrix (Fin r ⊕ Fin m) (Fin r ⊕ Fin m) ℂ)) (hT : ∀ A ∈ T, A.rank ≤ r)
    (E A : Matrix (Fin r ⊕ Fin m) (Fin r ⊕ Fin m) ℂ)
    (hE : E ∈ T) (hA : A ∈ T) (f : Fin r → (Fin r ⊕ Fin m) → ℂ)
    (hf : ∀ i, E *ᵥ f i = Pi.single (Sum.inl i) 1) (u : (Fin r ⊕ Fin m) → ℂ)
    (hu : ∀ s : ℂ, s ≠ 0 → ∃ w, (E + s • A) *ᵥ w = u) (j : Fin m) : u (Sum.inr j) = 0 := by
  by_contra hne
  let g : ℂ → Option (Fin r) → (Fin r ⊕ Fin m) → ℂ :=
    fun s o => o.elim u (fun i => E *ᵥ f i + s • (A *ᵥ f i))
  have hg0 : LinearIndependent ℂ (g 0) := by
    rw [linearIndependent_option]
    constructor
    · have h1 := (Pi.basisFun ℂ (Fin r ⊕ Fin m)).linearIndependent.comp (Sum.inl : Fin r → _)
        Sum.inl_injective
      convert h1 using 1
      ext i : 1
      simp [g, hf]
    · intro hmem
      have : Submodule.span ℂ (Set.range (g 0 ∘ (some : Fin r → Option (Fin r)))) ≤
          LinearMap.ker (LinearMap.proj (R := ℂ) (φ := fun _ : Fin r ⊕ Fin m => ℂ) (Sum.inr j)) := by
        rw [Submodule.span_le]
        rintro _ ⟨i, rfl⟩
        simp [g, hf]
      exact hne (by simpa [g] using this hmem)
  have hcont : Continuous g := by
    refine continuous_pi fun o => ?_
    cases o with
    | none => exact continuous_const
    | some i => exact continuous_const.add (continuous_id.smul continuous_const)
  have hev : ∀ᶠ s in 𝓝[≠] (0:ℂ), LinearIndependent ℂ (g s) :=
    (hcont.tendsto 0).mono_left nhdsWithin_le_nhds |>.eventually hg0.eventually
  obtain ⟨s, hs, hs0⟩ := (hev.and self_mem_nhdsWithin).exists
  have hs0' : s ≠ 0 := hs0
  have hle : Submodule.span ℂ (Set.range (g s)) ≤ LinearMap.range (E + s • A).mulVecLin := by
    rw [Submodule.span_le]
    rintro _ ⟨o, rfl⟩
    cases o with
    | none => obtain ⟨w, hw⟩ := hu s hs0'; exact ⟨w, hw⟩
    | some i =>
      refine ⟨f i, ?_⟩
      simp [g, Matrix.add_mulVec, Matrix.smul_mulVec]
  have h1 := Submodule.finrank_mono hle
  rw [finrank_span_eq_card hs, Fintype.card_option, Fintype.card_fin] at h1
  have h2 := hT _ (T.add_mem hE (T.smul_mem s hA))
  rw [Matrix.rank] at h2
  omega

variable (T : Submodule ℂ (Matrix (Fin r ⊕ Fin m) (Fin r ⊕ Fin m) ℂ)) (hT : ∀ A ∈ T, A.rank ≤ r)
include hT

lemma basis_vec (X Y : Matrix (Fin r) (Fin r) ℂ) (hXY : X * Y = 1) (i : Fin r) :
    (fromBlocks X 0 0 0 : Matrix (Fin r ⊕ Fin m) (Fin r ⊕ Fin m) ℂ) *ᵥ
      (Sum.elim (Y *ᵥ Pi.single i 1) 0) = Pi.single (Sum.inl i) 1 := by
  rw [fromBlocks_mulVec]
  simp only [Sum.elim_comp_inl, Sum.elim_comp_inr, mulVec_mulVec, hXY, one_mulVec, zero_mulVec,
    add_zero]
  ext (k | k) <;> simp [Pi.single_apply]

lemma block22 (X Y : Matrix (Fin r) (Fin r) ℂ) (hXY : X * Y = 1) (hX : fromBlocks X 0 0 0 ∈ T)
    (A) (hA : A ∈ T) : A.toBlocks₂₂ = 0 := by
  ext i j
  have := perturb T hT (fromBlocks X 0 0 0) A hX hA (fun i => Sum.elim (Y *ᵥ Pi.single i 1) 0)
    (basis_vec T hT X Y hXY) (A *ᵥ Pi.single (Sum.inr j) 1) (by
      intro s hs
      refine ⟨s⁻¹ • Pi.single (Sum.inr j) 1, ?_⟩
      have h0 : (fromBlocks X 0 0 0 : Matrix (Fin r ⊕ Fin m) (Fin r ⊕ Fin m) ℂ) *ᵥ
          Pi.single (Sum.inr j) 1 = 0 := by
        ext (k | k) <;> simp
      rw [Matrix.add_mulVec, Matrix.smul_mulVec, Matrix.mulVec_smul, Matrix.mulVec_smul, h0,
        smul_zero, zero_add, smul_smul, mul_inv_cancel₀ hs, one_smul]) i
  simpa [toBlocks₂₂] using this

lemma block_prod (X Y : Matrix (Fin r) (Fin r) ℂ) (hXY : X * Y = 1) (hX : fromBlocks X 0 0 0 ∈ T)
    (A) (hA : A ∈ T) : A.toBlocks₂₁ * Y * A.toBlocks₁₂ = 0 := by
  have h22 := block22 T hT X Y hXY hX A hA
  ext i j
  set w0 : Fin r ⊕ Fin m → ℂ := Sum.elim (Y *ᵥ (A.toBlocks₁₂ *ᵥ Pi.single j 1)) 0 with hw0
  have hEw : (fromBlocks X 0 0 0 : Matrix (Fin r ⊕ Fin m) (Fin r ⊕ Fin m) ℂ) *ᵥ w0 =
      A *ᵥ Pi.single (Sum.inr j) 1 := by
    rw [hw0, fromBlocks_mulVec]
    simp only [Sum.elim_comp_inl, Sum.elim_comp_inr, mulVec_mulVec, ← Matrix.mul_assoc, hXY,
      Matrix.one_mul, zero_mulVec, add_zero]
    ext (k | k)
    · simp [toBlocks₁₂]
    · have := congrFun (congrFun h22 k) j
      simp [toBlocks₂₂] at this
      simp [this]
  have h0 : (fromBlocks X 0 0 0 : Matrix (Fin r ⊕ Fin m) (Fin r ⊕ Fin m) ℂ) *ᵥ
      Pi.single (Sum.inr j) 1 = 0 := by
    ext (k | k) <;> simp
  have := perturb T hT (fromBlocks X 0 0 0) A hX hA (fun i => Sum.elim (Y *ᵥ Pi.single i 1) 0)
    (basis_vec T hT X Y hXY) (A *ᵥ w0) (by
      intro s hs
      refine ⟨(-(s⁻¹ * s⁻¹)) • (Pi.single (Sum.inr j) 1 - s • w0), ?_⟩
      rw [Matrix.add_mulVec, Matrix.smul_mulVec, Matrix.mulVec_smul, Matrix.mulVec_smul,
        Matrix.mulVec_sub, Matrix.mulVec_sub, Matrix.mulVec_smul, Matrix.mulVec_smul, h0, hEw]
      ext k
      simp only [Pi.add_apply, Pi.smul_apply, Pi.sub_apply, smul_eq_mul, Pi.zero_apply]
      field_simp
      ring) i
  have e : A = fromBlocks A.toBlocks₁₁ A.toBlocks₁₂ A.toBlocks₂₁ A.toBlocks₂₂ :=
    (fromBlocks_toBlocks A).symm
  rw [e, hw0, fromBlocks_mulVec] at this
  simp only [Sum.elim_comp_inl, Sum.elim_comp_inr, mulVec_mulVec, mulVec_zero, add_zero,
    Sum.elim_inr] at this
  rw [← Matrix.mul_assoc] at this
  simpa using this

omit hT

/-- the block projections as linear maps -/
def p11 : Matrix (Fin r ⊕ Fin m) (Fin r ⊕ Fin m) ℂ →ₗ[ℂ] Matrix (Fin r) (Fin r) ℂ :=
  { toFun := fun A => A.toBlocks₁₁, map_add' := fun _ _ => rfl, map_smul' := fun _ _ => rfl }
def p12 : Matrix (Fin r ⊕ Fin m) (Fin r ⊕ Fin m) ℂ →ₗ[ℂ] Matrix (Fin r) (Fin m) ℂ :=
  { toFun := fun A => A.toBlocks₁₂, map_add' := fun _ _ => rfl, map_smul' := fun _ _ => rfl }
def p21 : Matrix (Fin r ⊕ Fin m) (Fin r ⊕ Fin m) ℂ →ₗ[ℂ] Matrix (Fin m) (Fin r) ℂ :=
  { toFun := fun A => A.toBlocks₂₁, map_add' := fun _ _ => rfl, map_smul' := fun _ _ => rfl }

lemma finrank_split {V W : Type*} [AddCommGroup V] [Module ℂ V] [FiniteDimensional ℂ V]
    [AddCommGroup W] [Module ℂ W] (S : Submodule ℂ V) (φ : V →ₗ[ℂ] W) :
    finrank ℂ S = finrank ℂ (S.map φ) + finrank ℂ (S ⊓ LinearMap.ker φ : Submodule ℂ V) := by
  have h := LinearMap.finrank_range_add_finrank_ker (φ.domRestrict S)
  rw [← h, LinearMap.range_domRestrict, LinearMap.ker_domRestrict]
  congr 1
  rw [← Submodule.map_comap_subtype, Submodule.finrank_map_subtype_eq]

lemma pairing (P : Submodule ℂ (Matrix (Fin r) (Fin m) ℂ)) (Q : Submodule ℂ (Matrix (Fin m) (Fin r) ℂ))
    (h : ∀ A ∈ P, ∀ B ∈ Q, B * A = 0) : finrank ℂ P + finrank ℂ Q ≤ r * m := by
  let β : Matrix (Fin m) (Fin r) ℂ →ₗ[ℂ] Dual ℂ (Matrix (Fin r) (Fin m) ℂ) :=
    LinearMap.mk₂ ℂ (fun B A => (B * A).trace)
      (by intro a b c; rw [Matrix.add_mul, trace_add]) (by intro c a b; rw [Matrix.smul_mul, trace_smul])
      (by intro a b c; rw [Matrix.mul_add, trace_add]) (by intro c a b; rw [Matrix.mul_smul, trace_smul])
  have hinj : Function.Injective β := by
    intro B B' hB
    rw [ext_iff_trace_mul_right]
    intro x
    exact congrArg (fun φ : Dual ℂ (Matrix (Fin r) (Fin m) ℂ) => φ x) hB
  have hle : Q.map β ≤ P.dualAnnihilator := by
    rintro _ ⟨B, hB, rfl⟩
    rw [Submodule.mem_dualAnnihilator]
    intro A hA
    change (B * A).trace = 0
    rw [h A hA B hB, trace_zero]
  have h1 := Submodule.finrank_mono hle
  rw [← (Submodule.equivMapOfInjective β hinj Q).finrank_eq] at h1
  have h2 := Subspace.finrank_add_finrank_dualAnnihilator_eq P
  rw [finrank_matrix, Fintype.card_fin, Fintype.card_fin, finrank_self, mul_one] at h2
  omega

include hT in
theorem block (hE : fromBlocks 1 0 0 0 ∈ T) :
    finrank ℂ T ≤ (r + m) * r ∧ (finrank ℂ T = (r + m) * r →
      (∀ A ∈ T, A.toBlocks₂₂ = 0 ∧ A.toBlocks₂₁ = 0) ∨ (∀ A ∈ T, A.toBlocks₂₂ = 0 ∧ A.toBlocks₁₂ = 0)) := by
  have h22 : ∀ A ∈ T, A.toBlocks₂₂ = 0 := block22 T hT 1 1 (by simp) hE
  have hpr : ∀ A ∈ T, A.toBlocks₂₁ * A.toBlocks₁₂ = 0 := by
    intro A hA
    have := block_prod T hT 1 1 (by simp) hE A hA
    rwa [Matrix.mul_one] at this
  set K := T ⊓ LinearMap.ker (p12 (r := r) (m := m)) with hK
  set K' := K ⊓ LinearMap.ker (p21 (r := r) (m := m)) with hK'
  have s1 := finrank_split T p12
  have s2 := finrank_split K p21
  have s3 := finrank_split K' p11
  rw [← hK] at s1
  rw [← hK'] at s2
  have hbot : K' ⊓ LinearMap.ker (p11 (r := r) (m := m)) = ⊥ := by
    rw [eq_bot_iff]
    rintro A ⟨⟨⟨h1, h2⟩, h3⟩, h4⟩
    have e2 : A.toBlocks₁₂ = 0 := h2
    have e3 : A.toBlocks₂₁ = 0 := h3
    have e4 : A.toBlocks₁₁ = 0 := h4
    rw [Submodule.mem_bot, ← fromBlocks_toBlocks A, e2, e3, e4, h22 A h1, fromBlocks_zero]
  rw [hbot, finrank_bot, add_zero] at s3
  have hle3 : finrank ℂ (K'.map (p11 (r := r) (m := m))) ≤ r * r := by
    have := Submodule.finrank_le (K'.map (p11 (r := r) (m := m)))
    rwa [finrank_matrix, Fintype.card_fin, finrank_self, mul_one] at this
  have hpair := pairing (T.map p12) (K.map p21) (by
    rintro _ ⟨A, hA, rfl⟩ _ ⟨B, ⟨hB, hB'⟩, rfl⟩
    have e2 : B.toBlocks₁₂ = 0 := hB'
    have h := hpr _ (T.add_mem hA hB)
    have e : (A + B).toBlocks₂₁ * (A + B).toBlocks₁₂ =
        (A.toBlocks₂₁ + B.toBlocks₂₁) * (A.toBlocks₁₂ + B.toBlocks₁₂) := rfl
    rw [e, e2, add_zero, Matrix.add_mul, hpr A hA, zero_add] at h
    exact h)
  have hring : (r + m) * r = r * m + r * r := by ring
  refine ⟨by omega, fun heq => ?_⟩
  have htop : K'.map (p11 (r := r) (m := m)) = ⊤ := by
    apply Submodule.eq_top_of_finrank_eq
    rw [finrank_matrix, Fintype.card_fin, finrank_self, mul_one]
    omega
  have hall : ∀ X : Matrix (Fin r) (Fin r) ℂ,
      (fromBlocks X 0 0 0 : Matrix (Fin r ⊕ Fin m) (Fin r ⊕ Fin m) ℂ) ∈ T := by
    intro X
    have : X ∈ K'.map (p11 (r := r) (m := m)) := by rw [htop]; trivial
    obtain ⟨A, ⟨⟨h1, h2⟩, h3⟩, h4⟩ := this
    have e2 : A.toBlocks₁₂ = 0 := h2
    have e3 : A.toBlocks₂₁ = 0 := h3
    have e4 : A.toBlocks₁₁ = X := h4
    have : A = fromBlocks X 0 0 0 := by
      conv_lhs => rw [← fromBlocks_toBlocks A, e2, e3, e4, h22 A h1]
    rwa [← this]
  have hor : ∀ A ∈ T, A.toBlocks₂₁ = 0 ∨ A.toBlocks₁₂ = 0 := by
    intro A hA
    by_contra hcon
    push Not at hcon
    obtain ⟨h1, h2⟩ := hcon
    obtain ⟨a, i, hai⟩ : ∃ a i, A.toBlocks₂₁ a i ≠ 0 := by
      by_contra h; push Not at h; exact h1 (by ext a i; exact h a i)
    obtain ⟨j, b, hjb⟩ : ∃ j b, A.toBlocks₁₂ j b ≠ 0 := by
      by_contra h; push Not at h; exact h2 (by ext a i; exact h a i)
    obtain ⟨c, hc⟩ : ∃ c : ℂ, (1 - c • single i j (1:ℂ)) * (1 + single i j (1:ℂ)) = 1 := by
      by_cases hij : i = j
      · subst hij
        refine ⟨1/2, ?_⟩
        rw [Matrix.sub_mul, Matrix.mul_add, Matrix.mul_add, Matrix.smul_mul, Matrix.smul_mul,
          single_mul_single_same, Matrix.mul_one, Matrix.one_mul, Matrix.mul_one, one_mul]
        module
      · refine ⟨1, ?_⟩
        rw [Matrix.sub_mul, Matrix.mul_add, Matrix.mul_add, Matrix.smul_mul, Matrix.smul_mul,
          single_mul_single_of_ne _ _ _ _ (Ne.symm hij), Matrix.mul_one, Matrix.one_mul, Matrix.mul_one]
        module
    have h3 := block_prod T hT _ _ hc (hall _) A hA
    rw [Matrix.mul_add, Matrix.add_mul, Matrix.mul_one, hpr A hA, zero_add] at h3
    have h4 := congrFun (congrFun h3 a) b
    rw [Matrix.mul_apply, Finset.sum_eq_single j] at h4
    · rw [mul_single_apply_same, mul_one, Matrix.zero_apply] at h4
      exact (mul_ne_zero hai hjb) h4
    · intro k _ hk
      rw [mul_single_apply_of_ne _ _ _ _ _ hk, zero_mul]
    · intro h; exact absurd (Finset.mem_univ _) h
  by_contra hcon
  push Not at hcon
  obtain ⟨⟨A, hA, hA'⟩, ⟨B, hB, hB'⟩⟩ := hcon
  have a1 := hA' (h22 A hA)
  have b1 := hB' (h22 B hB)
  have a2 := (hor A hA).resolve_left a1
  have b2 := (hor B hB).resolve_right b1
  rcases hor _ (T.add_mem hA hB) with h | h
  · have e : (A + B).toBlocks₂₁ = A.toBlocks₂₁ + B.toBlocks₂₁ := rfl
    rw [e, b2, add_zero] at h; exact a1 h
  · have e : (A + B).toBlocks₁₂ = A.toBlocks₁₂ + B.toBlocks₁₂ := rfl
    rw [e, a2, zero_add] at h; exact b1 h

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
  open Matrix in
  obtain ⟨E, hES, hmax⟩ : ∃ E ∈ S, ∀ A ∈ S, A.rank ≤ E.rank := by
    have hne : ((fun A : Matrix (Fin n) (Fin n) ℂ => A.rank) '' (S : Set _)).Nonempty :=
      ⟨_, 0, S.zero_mem, rfl⟩
    have hb : BddAbove ((fun A : Matrix (Fin n) (Fin n) ℂ => A.rank) '' (S : Set _)) :=
      ⟨r, by rintro _ ⟨A, hA, rfl⟩; exact hS A hA⟩
    obtain ⟨E, hE, hE'⟩ := Nat.sSup_mem hne hb
    exact ⟨E, hE, fun A hA => by
      simp only at hE'; rw [hE']; exact le_csSup hb ⟨A, hA, rfl⟩⟩
  obtain ⟨V, U, e, hV, hU, hVU⟩ := Matrix.exists_rank_normal_form E
  have hkr : E.rank ≤ r := hS E hES
  have hkn : E.rank ≤ n := hkr.trans hr
  have hcard : Fintype.card (Fin n) = n := Fintype.card_fin n
  have hVd := (Matrix.isUnit_iff_isUnit_det _).1 hV
  have hUd := (Matrix.isUnit_iff_isUnit_det _).1 hU
  let Φ : Matrix (Fin n) (Fin n) ℂ →ₗ[ℂ]
      Matrix (Fin E.rank ⊕ Fin (Fintype.card (Fin n) - E.rank))
        (Fin E.rank ⊕ Fin (Fintype.card (Fin n) - E.rank)) ℂ :=
    { toFun := fun A => (V * A * U).submatrix e.symm e.symm
      map_add' := fun A B => by rw [Matrix.mul_add, Matrix.add_mul]; rfl
      map_smul' := fun c A => by rw [Matrix.mul_smul, Matrix.smul_mul]; rfl }
  have hinj : Function.Injective Φ := by
    intro A B hAB
    have h1 : V * A * U = V * B * U := by
      ext i j
      have := congrFun (congrFun hAB (e i)) (e j)
      simpa [Φ] using this
    have h2 := (Matrix.isUnit_iff_isUnit_det _).2 hUd
    exact hV.mul_left_cancel (h2.mul_right_cancel h1)
  have hΦE : Φ E = Matrix.fromBlocks 1 0 0 0 := by
    change (V * E * U).submatrix e.symm e.symm = _
    rw [hVU, Matrix.submatrix_submatrix]; simp
  have hfin : Module.finrank ℂ (S.map Φ) = Module.finrank ℂ S :=
    (Submodule.equivMapOfInjective Φ hinj S).finrank_eq.symm
  have hrank : ∀ A ∈ S.map Φ, A.rank ≤ E.rank := by
    rintro _ ⟨A, hA, rfl⟩
    change ((V * A * U).submatrix e.symm e.symm).rank ≤ _
    rw [Matrix.rank_submatrix, Matrix.rank_mul_eq_left_of_isUnit_det U _ hUd,
      Matrix.rank_mul_eq_right_of_isUnit_det V _ hVd]
    exact hmax A hA
  obtain ⟨hb1, hb2⟩ := P6.block (S.map Φ) hrank (hΦE ▸ Submodule.mem_map_of_mem hES)
  have hsum : E.rank + (Fintype.card (Fin n) - E.rank) = n := by omega
  rw [hsum, hfin] at hb1 hb2
  refine ⟨hb1.trans (Nat.mul_le_mul_left _ hkr), fun heq => ?_⟩
  have hk : E.rank = r := by
    rcases Nat.eq_zero_or_pos n with h0 | hpos
    · omega
    · rw [heq] at hb1
      exact le_antisymm hkr (Nat.le_of_mul_le_mul_left hb1 hpos)
  have hVV : V⁻¹ * V = 1 := Matrix.nonsing_inv_mul V hVd
  have hUU : U * U⁻¹ = 1 := Matrix.mul_nonsing_inv U hUd
  have hVV' : V * V⁻¹ = 1 := Matrix.mul_nonsing_inv V hVd
  have hUU' : U⁻¹ * U = 1 := Matrix.nonsing_inv_mul U hUd
  rcases hb2 (by rw [heq, hk]) with h | h
  · left
    let G : (Fin E.rank → ℂ) →ₗ[ℂ] (Fin n → ℂ) :=
      { toFun := fun c => V⁻¹ *ᵥ (fun i => Sum.elim c 0 (e i))
        map_add' := fun c d => by
          rw [← Matrix.mulVec_add]; congr 1; ext i
          rcases h : e i with k | k <;> simp [h]
        map_smul' := fun a c => by
          rw [RingHom.id_apply, ← Matrix.mulVec_smul]; congr 1; ext i
          rcases h : e i with k | k <;> simp [h] }
    have hG : Function.Injective G := by
      intro c d hcd
      have h1 : V *ᵥ (G c) = V *ᵥ (G d) := by rw [hcd]
      simp only [G, LinearMap.coe_mk, AddHom.coe_mk, Matrix.mulVec_mulVec, hVV', Matrix.one_mulVec] at h1
      ext k
      have := congrFun h1 (e.symm (Sum.inl k))
      simpa using this
    refine ⟨LinearMap.range G, ?_, ?_⟩
    · rw [LinearMap.finrank_range_of_inj hG, Module.finrank_fin_fun, hk]
    · rintro A hA _ ⟨x, rfl⟩
      obtain ⟨h1, h2⟩ := h _ (Submodule.mem_map_of_mem hA)
      refine ⟨fun k => (V *ᵥ (A *ᵥ x)) (e.symm (Sum.inl k)), ?_⟩
      simp only [G, LinearMap.coe_mk, AddHom.coe_mk, Matrix.mulVecLin_apply]
      have key : (fun i => Sum.elim (fun k => (V *ᵥ (A *ᵥ x)) (e.symm (Sum.inl k))) 0 (e i)) =
          V *ᵥ (A *ᵥ x) := by
        ext i
        rcases h3 : e i with k | k
        · rw [Sum.elim_inl, ← h3, Equiv.symm_apply_apply]
        · rw [Sum.elim_inr, Pi.zero_apply]
          have h4 : V *ᵥ (A *ᵥ x) = (V * A * U) *ᵥ (U⁻¹ *ᵥ x) := by
            rw [Matrix.mulVec_mulVec, Matrix.mulVec_mulVec, Matrix.mul_assoc, hUU, Matrix.mul_one]
          rw [h4, Matrix.mulVec, dotProduct, eq_comm]
          apply Finset.sum_eq_zero
          intro l _
          have h5 : (V * A * U) i l = Φ A (e i) (e l) := by simp [Φ]
          rw [h5, h3]
          rcases e l with l' | l'
          · have := congrFun (congrFun h2 k) l'
            simp only [Matrix.toBlocks₂₁, Matrix.of_apply, Matrix.zero_apply] at this
            rw [this, zero_mul]
          · have := congrFun (congrFun h1 k) l'
            simp only [Matrix.toBlocks₂₂, Matrix.of_apply, Matrix.zero_apply] at this
            rw [this, zero_mul]
      rw [key, Matrix.mulVec_mulVec, hVV, Matrix.one_mulVec]
  · right
    let G : (Fin (Fintype.card (Fin n) - E.rank) → ℂ) →ₗ[ℂ] (Fin n → ℂ) :=
      { toFun := fun c => U *ᵥ (fun i => Sum.elim (0 : Fin E.rank → ℂ) c (e i))
        map_add' := fun c d => by
          rw [← Matrix.mulVec_add]; congr 1; ext i
          rcases h : e i with k | k <;> simp [h]
        map_smul' := fun a c => by
          rw [RingHom.id_apply, ← Matrix.mulVec_smul]; congr 1; ext i
          rcases h : e i with k | k <;> simp [h] }
    have hG : Function.Injective G := by
      intro c d hcd
      have h1 : U⁻¹ *ᵥ (G c) = U⁻¹ *ᵥ (G d) := by rw [hcd]
      simp only [G, LinearMap.coe_mk, AddHom.coe_mk, Matrix.mulVec_mulVec, hUU', Matrix.one_mulVec] at h1
      ext k
      have := congrFun h1 (e.symm (Sum.inr k))
      simpa using this
    refine ⟨LinearMap.range G, ?_, ?_⟩
    · rw [LinearMap.finrank_range_of_inj hG, Module.finrank_fin_fun, hk, hcard]
    · rintro A hA _ ⟨c, rfl⟩
      obtain ⟨h1, h2⟩ := h _ (Submodule.mem_map_of_mem hA)
      rw [LinearMap.mem_ker, Matrix.mulVecLin_apply]
      have h3 : V *ᵥ (A *ᵥ (G c)) = 0 := by
        simp only [G, LinearMap.coe_mk, AddHom.coe_mk]
        rw [Matrix.mulVec_mulVec, Matrix.mulVec_mulVec]
        ext i
        rw [Matrix.mulVec, dotProduct, Pi.zero_apply]
        apply Finset.sum_eq_zero
        intro l _
        have h5 : (V * A * U) i l = Φ A (e i) (e l) := by simp [Φ]
        rw [h5]
        rcases e l with l' | l'
        · simp
        · rcases e i with k | k
          · have := congrFun (congrFun h2 k) l'
            simp only [Matrix.toBlocks₁₂, Matrix.of_apply, Matrix.zero_apply] at this
            rw [this, zero_mul]
          · have := congrFun (congrFun h1 k) l'
            simp only [Matrix.toBlocks₂₂, Matrix.of_apply, Matrix.zero_apply] at this
            rw [this, zero_mul]
      have h4 : A *ᵥ (G c) = V⁻¹ *ᵥ (V *ᵥ (A *ᵥ (G c))) := by
        rw [Matrix.mulVec_mulVec, hVV, Matrix.one_mulVec]
      rw [h4, h3, Matrix.mulVec_zero]

#print axioms problem6
