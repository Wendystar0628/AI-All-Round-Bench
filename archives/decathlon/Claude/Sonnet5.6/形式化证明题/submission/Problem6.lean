import Mathlib.LinearAlgebra.Matrix.Rank
import Mathlib.LinearAlgebra.Matrix.SchurComplement
import Mathlib.LinearAlgebra.Matrix.Trace
import Mathlib.LinearAlgebra.Dual.Lemmas
import Mathlib.LinearAlgebra.Projection
import Mathlib.Analysis.Matrix.Normed
import Mathlib.Topology.Instances.Matrix
import Mathlib.Analysis.Complex.Basic
import Mathlib.Analysis.Normed.Ring.Units

open Matrix Module Filter Topology

/-- If the rank of a block matrix is at most the size of an invertible top-left block,
the Schur complement vanishes. -/
lemma schur_zero {m k : ℕ} (B : Matrix (Fin m) (Fin m) ℂ) (C : Matrix (Fin m) (Fin k) ℂ)
    (D : Matrix (Fin k) (Fin m) ℂ) (E : Matrix (Fin k) (Fin k) ℂ) (hB : IsUnit B.det)
    (h : (fromBlocks B C D E).rank ≤ m) : E = D * B⁻¹ * C := by
  set M := fromBlocks B C D E with hM
  let ρ : LinearMap.ker M.mulVecLin →ₗ[ℂ] (Fin k → ℂ) :=
    (LinearMap.funLeft ℂ ℂ Sum.inr).comp (LinearMap.ker M.mulVecLin).subtype
  have hsplit : ∀ z : Fin m ⊕ Fin k → ℂ, M.mulVec z = 0 →
      z ∘ Sum.inl = -(B⁻¹ *ᵥ (C *ᵥ (z ∘ Sum.inr))) ∧
      D *ᵥ (z ∘ Sum.inl) + E *ᵥ (z ∘ Sum.inr) = 0 := by
    intro z hz
    rw [hM, fromBlocks_mulVec] at hz
    have h1 : B *ᵥ (z ∘ Sum.inl) + C *ᵥ (z ∘ Sum.inr) = 0 := by
      ext i
      exact congrFun hz (Sum.inl i)
    have h2 : D *ᵥ (z ∘ Sum.inl) + E *ᵥ (z ∘ Sum.inr) = 0 := by
      ext i
      exact congrFun hz (Sum.inr i)
    refine ⟨?_, h2⟩
    have h3 := congrArg (fun v => B⁻¹ *ᵥ v) (eq_neg_of_add_eq_zero_left h1)
    simpa [mulVec_mulVec, nonsing_inv_mul B hB, mulVec_neg] using h3
  have hinj : Function.Injective ρ := by
    rw [← LinearMap.ker_eq_bot, LinearMap.ker_eq_bot']
    rintro ⟨z, hz⟩ h0
    have h0' : z ∘ Sum.inr = 0 := h0
    have h1 := (hsplit z hz).1
    rw [h0', mulVec_zero, mulVec_zero, neg_zero] at h1
    ext i
    rcases i with i | i
    · exact congrFun h1 i
    · exact congrFun h0' i
  have hdim : finrank ℂ (LinearMap.ker M.mulVecLin) = finrank ℂ (Fin k → ℂ) := by
    refine le_antisymm (LinearMap.finrank_le_finrank_of_injective hinj) ?_
    have h1 := LinearMap.finrank_range_add_finrank_ker M.mulVecLin
    rw [finrank_fintype_fun_eq_card, Fintype.card_sum, Fintype.card_fin, Fintype.card_fin] at h1
    have h2 : finrank ℂ (LinearMap.range M.mulVecLin) ≤ m := h
    rw [finrank_fin_fun]
    omega
  have hsurj := (LinearMap.injective_iff_surjective_of_finrank_eq_finrank hdim).mp hinj
  have hzero : E - D * B⁻¹ * C = 0 := by
    apply ext_iff_mulVec.mpr
    intro y
    obtain ⟨⟨z, hz⟩, hzy⟩ := hsurj y
    have hzy' : z ∘ Sum.inr = y := hzy
    obtain ⟨h1, h2⟩ := hsplit z hz
    rw [hzy'] at h1 h2
    rw [h1, mulVec_neg, mulVec_mulVec, mulVec_mulVec] at h2
    rw [sub_mulVec, zero_mulVec, ← h2]
    abel
  exact sub_eq_zero.mp hzero

lemma eventually_det_ne {m : ℕ} (C : Matrix (Fin m) (Fin m) ℂ) :
    ∀ᶠ s : ℂ in 𝓝 0, (1 + s • C).det ≠ 0 := by
  have hc : Continuous fun s : ℂ => (1 + s • C).det :=
    (continuous_const.add (continuous_id.smul continuous_const)).matrix_det
  have h0 : (1 + (0 : ℂ) • C).det ≠ 0 := by simp
  exact hc.continuousAt.eventually_ne h0

lemma block_vanish {m k : ℕ}
    (S : Submodule ℂ (Matrix (Fin m ⊕ Fin k) (Fin m ⊕ Fin k) ℂ))
    (hJ : fromBlocks 1 0 0 0 ∈ S) (hS : ∀ A ∈ S, A.rank ≤ m)
    (A : Matrix (Fin m ⊕ Fin k) (Fin m ⊕ Fin k) ℂ) (hA : A ∈ S) :
    A.toBlocks₂₂ = 0 ∧ A.toBlocks₂₁ * A.toBlocks₁₂ = 0 := by
  set A11 := A.toBlocks₁₁ with h11
  set A12 := A.toBlocks₁₂ with h12
  set A21 := A.toBlocks₂₁ with h21
  set A22 := A.toBlocks₂₂ with h22
  set G : ℂ → Matrix (Fin k) (Fin k) ℂ := fun s => A21 * (1 + s • A11)⁻¹ * A12 with hG
  have hev : ∀ᶠ s : ℂ in 𝓝[≠] 0, A22 = s • G s := by
    have h1 := (eventually_det_ne A11).filter_mono (nhdsWithin_le_nhds (s := {(0 : ℂ)}ᶜ))
    filter_upwards [h1, self_mem_nhdsWithin] with s hdet hs
    have hs0 : s ≠ 0 := hs
    have hmem : fromBlocks 1 0 0 0 + s • A ∈ S := S.add_mem hJ (S.smul_mem s hA)
    have e : fromBlocks 1 0 0 0 + s • A
        = fromBlocks (1 + s • A11) (s • A12) (s • A21) (s • A22) := by
      conv_lhs => rw [← fromBlocks_toBlocks A]
      rw [fromBlocks_smul, fromBlocks_add, zero_add, zero_add, zero_add]
    have h2 := schur_zero (1 + s • A11) (s • A12) (s • A21) (s • A22)
      (isUnit_iff_ne_zero.mpr hdet) (e ▸ hS _ hmem)
    rw [Matrix.smul_mul, Matrix.smul_mul, Matrix.mul_smul] at h2
    exact smul_right_injective _ hs0 h2
  have hGc : ContinuousAt G 0 := by
    have h1 : ContinuousAt (fun s : ℂ => (1 + s • A11)⁻¹) 0 := by
      have h2 : ContinuousAt (Inv.inv : Matrix (Fin m) (Fin m) ℂ → _) (1 + (0 : ℂ) • A11) := by
        refine continuousAt_matrix_inv _ ?_
        have h3 : (1 + (0 : ℂ) • A11).det = ((1 : ℂˣ) : ℂ) := by simp
        rw [h3]
        exact NormedRing.inverse_continuousAt _
      have h4 : ContinuousAt (fun s : ℂ => 1 + s • A11) 0 :=
        (continuous_const.add (continuous_id.smul continuous_const)).continuousAt
      exact ContinuousAt.comp (g := Inv.inv) (f := fun s : ℂ => 1 + s • A11) (x := 0) h2 h4
    have h5 : Continuous fun X : Matrix (Fin m) (Fin m) ℂ => A21 * X * A12 :=
      (continuous_const.matrix_mul continuous_id).matrix_mul continuous_const
    exact h5.continuousAt.comp h1
  have hGc' : Tendsto G (𝓝[≠] 0) (𝓝 (G 0)) := hGc.tendsto.mono_left nhdsWithin_le_nhds
  have hA22 : A22 = 0 := by
    have h1 : Tendsto (fun s : ℂ => s • G s) (𝓝[≠] 0) (𝓝 ((0 : ℂ) • G 0)) :=
      (tendsto_id.mono_left nhdsWithin_le_nhds).smul hGc'
    rw [zero_smul] at h1
    have h2 : Tendsto (fun _ : ℂ => A22) (𝓝[≠] 0) (𝓝 0) :=
      h1.congr' (hev.mono fun s hs => hs.symm)
    exact tendsto_nhds_unique tendsto_const_nhds h2
  refine ⟨hA22, ?_⟩
  have h1 : ∀ᶠ s : ℂ in 𝓝[≠] 0, G s = 0 := by
    filter_upwards [hev, self_mem_nhdsWithin] with s hs hs0
    rw [hA22] at hs
    exact (smul_eq_zero.mp hs.symm).resolve_left hs0
  have h2 : Tendsto (fun _ : ℂ => (0 : Matrix (Fin k) (Fin k) ℂ)) (𝓝[≠] 0) (𝓝 (G 0)) :=
    hGc'.congr' h1
  have h3 : G 0 = 0 := tendsto_nhds_unique h2 tendsto_const_nhds
  simpa [hG] using h3

lemma core {m k : ℕ}
    (S : Submodule ℂ (Matrix (Fin m ⊕ Fin k) (Fin m ⊕ Fin k) ℂ))
    (hJ : fromBlocks 1 0 0 0 ∈ S) (hS : ∀ A ∈ S, A.rank ≤ m) :
    finrank ℂ S ≤ m * m + m * k ∧ (finrank ℂ S = m * m + m * k →
      (∀ A ∈ S, A.toBlocks₂₁ = 0) ∨ (∀ A ∈ S, A.toBlocks₁₂ = 0)) := by
  have hv := block_vanish S hJ hS
  have hlin : ∀ A ∈ S, ∀ B ∈ S,
      A.toBlocks₂₁ * B.toBlocks₁₂ + B.toBlocks₂₁ * A.toBlocks₁₂ = 0 := by
    intro A hA B hB
    have h1 := (hv _ (S.add_mem hA hB)).2
    have e1 : (A + B).toBlocks₂₁ = A.toBlocks₂₁ + B.toBlocks₂₁ := rfl
    have e2 : (A + B).toBlocks₁₂ = A.toBlocks₁₂ + B.toBlocks₁₂ := rfl
    rw [e1, e2, Matrix.add_mul, Matrix.mul_add, Matrix.mul_add, (hv A hA).2, (hv B hB).2,
      zero_add, add_zero] at h1
    exact h1
  let π : S →ₗ[ℂ] Matrix (Fin m) (Fin k) ℂ × Matrix (Fin k) (Fin m) ℂ :=
    { toFun := fun A => (A.1.toBlocks₁₂, A.1.toBlocks₂₁)
      map_add' := fun _ _ => rfl
      map_smul' := fun _ _ => rfl }
  let κ : LinearMap.ker π →ₗ[ℂ] Matrix (Fin m) (Fin m) ℂ :=
    { toFun := fun A => A.1.1.toBlocks₁₁
      map_add' := fun _ _ => rfl
      map_smul' := fun _ _ => rfl }
  have hker : ∀ A : LinearMap.ker π, A.1.1.toBlocks₁₂ = 0 ∧ A.1.1.toBlocks₂₁ = 0 := by
    intro A
    have h1 : π A.1 = 0 := A.2
    exact ⟨congrArg Prod.fst h1, congrArg Prod.snd h1⟩
  have hform : ∀ A : LinearMap.ker π, A.1.1 = fromBlocks (κ A) 0 0 0 := by
    intro A
    conv_lhs => rw [← fromBlocks_toBlocks A.1.1]
    rw [(hker A).1, (hker A).2, (hv _ A.1.2).1]
    rfl
  have hκ : Function.Injective κ := by
    intro A B h
    apply Subtype.ext
    apply Subtype.ext
    rw [hform A, hform B, h]
  set T := LinearMap.range π with hT
  let π1 : T →ₗ[ℂ] Matrix (Fin m) (Fin k) ℂ :=
    (LinearMap.fst ℂ _ _).comp T.subtype
  let ψ : Matrix (Fin k) (Fin m) ℂ →ₗ[ℂ] Module.Dual ℂ (Matrix (Fin m) (Fin k) ℂ) :=
    LinearMap.mk₂ ℂ (fun Y X => (Y * X).trace)
      (fun _ _ _ => by rw [Matrix.add_mul, trace_add])
      (fun _ _ _ => by rw [Matrix.smul_mul, trace_smul])
      (fun _ _ _ => by rw [Matrix.mul_add, trace_add])
      (fun _ _ _ => by rw [Matrix.mul_smul, trace_smul])
  have hψ : Function.Injective ψ := by
    rw [← LinearMap.ker_eq_bot, LinearMap.ker_eq_bot']
    intro Y hY
    ext i j
    have h1 : (Y * Matrix.single j i (1 : ℂ)).trace = 0 := LinearMap.congr_fun hY _
    rw [trace_mul_single] at h1
    simpa using h1
  have hmem : ∀ z : LinearMap.ker π1, ψ z.1.1.2 ∈ (LinearMap.range π1).dualAnnihilator := by
    intro z
    rw [Submodule.mem_dualAnnihilator]
    rintro w ⟨y, rfl⟩
    obtain ⟨A, hA⟩ := z.1.2
    obtain ⟨B, hB⟩ := y.2
    have hz1 : z.1.1.1 = 0 := z.2
    have h1 : A.1.toBlocks₁₂ = 0 := by
      rw [← hz1, ← hA]
      rfl
    have h2 : z.1.1.2 = A.1.toBlocks₂₁ := by
      rw [← hA]
      rfl
    have h3 : π1 y = B.1.toBlocks₁₂ := by
      show y.1.1 = _
      rw [← hB]
      rfl
    have h4 := hlin A.1 A.2 B.1 B.2
    rw [h1, Matrix.mul_zero, add_zero] at h4
    show (z.1.1.2 * π1 y).trace = 0
    rw [h2, h3, h4, trace_zero]
  let χ : LinearMap.ker π1 →ₗ[ℂ] (LinearMap.range π1).dualAnnihilator :=
    LinearMap.codRestrict _ (ψ.comp ((LinearMap.snd ℂ _ _).comp
      (T.subtype.comp (LinearMap.ker π1).subtype))) hmem
  have hχ : Function.Injective χ := by
    intro z w h
    have h1 : z.1.1.2 = w.1.1.2 := hψ (congrArg Subtype.val h)
    have h2 : z.1.1.1 = w.1.1.1 := by
      have hz : z.1.1.1 = 0 := z.2
      have hw : w.1.1.1 = 0 := w.2
      rw [hz, hw]
    exact Subtype.ext (Subtype.ext (Prod.ext h2 h1))
  have hTdim : finrank ℂ T ≤ m * k := by
    have h1 := LinearMap.finrank_range_add_finrank_ker π1
    have h2 := LinearMap.finrank_le_finrank_of_injective hχ
    have h3 := Subspace.finrank_add_finrank_dualAnnihilator_eq (LinearMap.range π1)
    rw [finrank_matrix, Fintype.card_fin, Fintype.card_fin, finrank_self, mul_one] at h3
    omega
  have hkerdim : finrank ℂ (LinearMap.ker π) ≤ m * m := by
    have h1 := LinearMap.finrank_le_finrank_of_injective hκ
    rwa [finrank_matrix, Fintype.card_fin, finrank_self, mul_one] at h1
  have hsum : finrank ℂ T + finrank ℂ (LinearMap.ker π) = finrank ℂ S :=
    LinearMap.finrank_range_add_finrank_ker π
  refine ⟨by omega, fun heq => ?_⟩
  have hkereq : finrank ℂ (LinearMap.ker π) = finrank ℂ (Matrix (Fin m) (Fin m) ℂ) := by
    rw [finrank_matrix, Fintype.card_fin, finrank_self, mul_one]
    omega
  have hκs : Function.Surjective κ := by
    have h1 : LinearMap.range κ = ⊤ := by
      apply Submodule.eq_top_of_finrank_eq
      rw [LinearMap.finrank_range_of_inj hκ]
      exact hkereq
    exact LinearMap.range_eq_top.mp h1
  have hall : ∀ M : Matrix (Fin m) (Fin m) ℂ, fromBlocks M 0 0 0 ∈ S := by
    intro M
    obtain ⟨A, hA⟩ := hκs M
    rw [← hA, ← hform A]
    exact A.1.2
  have hinv : ∀ A ∈ S, ∀ C : Matrix (Fin m) (Fin m) ℂ, C.det ≠ 0 →
      A.toBlocks₂₁ * C * A.toBlocks₁₂ = 0 := by
    intro A hA C hC
    have hCu : IsUnit C.det := isUnit_iff_ne_zero.mpr hC
    have hBu : IsUnit (C⁻¹).det := isUnit_nonsing_inv_det C hCu
    have hmemB : fromBlocks C⁻¹ A.toBlocks₁₂ A.toBlocks₂₁ 0 ∈ S := by
      have e : fromBlocks C⁻¹ A.toBlocks₁₂ A.toBlocks₂₁ 0
          = A + fromBlocks (C⁻¹ - A.toBlocks₁₁) 0 0 0 := by
        conv_rhs => arg 1; rw [← fromBlocks_toBlocks A]
        rw [fromBlocks_add, add_sub_cancel, add_zero, add_zero, add_zero, (hv A hA).1]
      rw [e]
      exact S.add_mem hA (hall _)
    have h1 := schur_zero _ _ _ _ hBu (hS _ hmemB)
    rw [nonsing_inv_nonsing_inv C hCu] at h1
    exact h1.symm
  have hanyC : ∀ A ∈ S, ∀ C : Matrix (Fin m) (Fin m) ℂ,
      A.toBlocks₂₁ * C * A.toBlocks₁₂ = 0 := by
    intro A hA C
    have h1 := (eventually_det_ne C).filter_mono (nhdsWithin_le_nhds (s := {(0 : ℂ)}ᶜ))
    have h2 : ∀ᶠ s : ℂ in 𝓝[≠] 0, (1 + s • C).det ≠ 0 ∧ s ≠ 0 :=
      h1.and self_mem_nhdsWithin
    obtain ⟨s, hdet, hs⟩ := h2.exists
    have h3 := hinv A hA _ hdet
    rw [Matrix.mul_add, Matrix.mul_one, Matrix.add_mul, (hv A hA).2, zero_add,
      Matrix.mul_smul, Matrix.smul_mul] at h3
    exact (smul_eq_zero.mp h3).resolve_left hs
  have hor : ∀ A ∈ S, A.toBlocks₁₂ = 0 ∨ A.toBlocks₂₁ = 0 := by
    intro A hA
    by_contra h
    rw [not_or] at h
    obtain ⟨h1, h2⟩ := h
    have h3 : ∃ a b, A.toBlocks₁₂ a b ≠ 0 := by
      by_contra h
      push Not at h
      exact h1 (Matrix.ext h)
    have h4 : ∃ c d, A.toBlocks₂₁ c d ≠ 0 := by
      by_contra h
      push Not at h
      exact h2 (Matrix.ext h)
    obtain ⟨a, b, hab⟩ := h3
    obtain ⟨c, d, hcd⟩ := h4
    have h5 := congrFun (congrFun (hanyC A hA (Matrix.single d a 1)) c) b
    rw [Matrix.mul_apply] at h5
    rw [Finset.sum_eq_single a] at h5
    · rw [mul_single_apply_same, mul_one, Matrix.zero_apply] at h5
      exact mul_ne_zero hcd hab h5
    · intro x _ hx
      rw [mul_single_apply_of_ne (hbj := hx), zero_mul]
    · exact fun h => absurd (Finset.mem_univ a) h
  by_cases h : ∀ A ∈ S, A.toBlocks₂₁ = 0
  · exact Or.inl h
  refine Or.inr fun B hB => ?_
  push Not at h
  obtain ⟨A, hA, hA21⟩ := h
  have hA12 : A.toBlocks₁₂ = 0 := (hor A hA).resolve_right hA21
  by_contra hB12
  have hB21 : B.toBlocks₂₁ = 0 := (hor B hB).resolve_left hB12
  have e1 : (A + B).toBlocks₂₁ = A.toBlocks₂₁ + B.toBlocks₂₁ := rfl
  have e2 : (A + B).toBlocks₁₂ = A.toBlocks₁₂ + B.toBlocks₁₂ := rfl
  rcases hor _ (S.add_mem hA hB) with h | h
  · rw [e2, hA12, zero_add] at h
    exact hB12 h
  · rw [e1, hB21, add_zero] at h
    exact hA21 h

/-- The theorem in the case where the bound `r` is attained. -/
lemma attained (n r : ℕ)
    (S : Submodule ℂ (Matrix (Fin n) (Fin n) ℂ))
    (hS : ∀ A ∈ S, A.rank ≤ r) (A0 : Matrix (Fin n) (Fin n) ℂ) (hA0 : A0 ∈ S)
    (hrank : A0.rank = r) :
    finrank ℂ S ≤ n * r ∧ (finrank ℂ S = n * r →
      (∃ U : Submodule ℂ (Fin n → ℂ), finrank ℂ U = r ∧
        ∀ A ∈ S, LinearMap.range A.mulVecLin ≤ U) ∨
      (∃ W : Submodule ℂ (Fin n → ℂ), finrank ℂ W = n - r ∧
        ∀ A ∈ S, W ≤ LinearMap.ker A.mulVecLin)) := by
  have hr : r ≤ n := by
    rw [← hrank]
    simpa using A0.rank_le_card_width
  obtain ⟨k, hk⟩ : ∃ k, k = n - r := ⟨_, rfl⟩
  set f0 := A0.mulVecLin with hf0
  set K := LinearMap.ker f0 with hK
  set R := LinearMap.range f0 with hR
  obtain ⟨C, hC⟩ := Submodule.exists_isCompl K
  obtain ⟨D, hD⟩ := Submodule.exists_isCompl R
  have hRd : finrank ℂ R = r := hrank
  have hKd : finrank ℂ K = k := by
    have h1 := LinearMap.finrank_range_add_finrank_ker f0
    rw [finrank_fin_fun, ← hR, ← hK, hRd] at h1
    omega
  have hCd : finrank ℂ C = r := by
    have h1 := Submodule.finrank_add_eq_of_isCompl hC
    rw [finrank_fin_fun, hKd] at h1
    omega
  have hDd : finrank ℂ D = k := by
    have h1 := Submodule.finrank_add_eq_of_isCompl hD
    rw [finrank_fin_fun, hRd] at h1
    omega
  let g : C →ₗ[ℂ] R := (f0.domRestrict C).codRestrict R (fun c => LinearMap.mem_range_self f0 c.1)
  have hg : Function.Injective g := by
    rw [← LinearMap.ker_eq_bot, LinearMap.ker_eq_bot']
    intro c hc
    have h1 : f0 c.1 = 0 := congrArg Subtype.val hc
    have h2 : c.1 ∈ K ⊓ C := ⟨h1, c.2⟩
    rw [hC.inf_eq_bot, Submodule.mem_bot] at h2
    exact Subtype.ext h2
  let gE : C ≃ₗ[ℂ] R := LinearEquiv.ofBijective g
    ⟨hg, (LinearMap.injective_iff_surjective_of_finrank_eq_finrank (by rw [hCd, hRd])).mp hg⟩
  let bC : Module.Basis (Fin r) ℂ C := Module.finBasisOfFinrankEq ℂ C hCd
  let bK : Module.Basis (Fin k) ℂ K := Module.finBasisOfFinrankEq ℂ K hKd
  let bD : Module.Basis (Fin k) ℂ D := Module.finBasisOfFinrankEq ℂ D hDd
  let sp := LinearEquiv.sumArrowLequivProdArrow (Fin r) (Fin k) ℂ ℂ
  let e1 : (Fin r ⊕ Fin k → ℂ) ≃ₗ[ℂ] (Fin n → ℂ) :=
    sp ≪≫ₗ (bC.equivFun.symm.prodCongr bK.equivFun.symm)
      ≪≫ₗ Submodule.prodEquivOfIsCompl C K hC.symm
  let e2 : (Fin r ⊕ Fin k → ℂ) ≃ₗ[ℂ] (Fin n → ℂ) :=
    sp ≪≫ₗ ((bC.equivFun.symm ≪≫ₗ gE).prodCongr bD.equivFun.symm)
      ≪≫ₗ Submodule.prodEquivOfIsCompl R D hD
  have he1 : ∀ v, e1 v = (bC.equivFun.symm (v ∘ Sum.inl) : Fin n → ℂ)
      + (bK.equivFun.symm (v ∘ Sum.inr) : Fin n → ℂ) := fun v => rfl
  have he2 : ∀ v, e2 v = (gE (bC.equivFun.symm (v ∘ Sum.inl)) : Fin n → ℂ)
      + (bD.equivFun.symm (v ∘ Sum.inr) : Fin n → ℂ) := fun v => rfl
  have hf0e : ∀ v, f0 (e1 v) = e2 (Sum.elim (v ∘ Sum.inl) 0) := by
    intro v
    rw [he1, he2, map_add]
    have h1 : f0 (bK.equivFun.symm (v ∘ Sum.inr) : Fin n → ℂ) = 0 :=
      (bK.equivFun.symm (v ∘ Sum.inr)).2
    have h2 : Sum.elim (v ∘ Sum.inl) (0 : Fin k → ℂ) ∘ Sum.inl = v ∘ Sum.inl := rfl
    have h3 : Sum.elim (v ∘ Sum.inl) (0 : Fin k → ℂ) ∘ Sum.inr = 0 := rfl
    rw [h1, h2, h3, map_zero, ZeroMemClass.coe_zero]
    rfl
  let Φ : Matrix (Fin n) (Fin n) ℂ ≃ₗ[ℂ] Matrix (Fin r ⊕ Fin k) (Fin r ⊕ Fin k) ℂ :=
    Matrix.toLin' ≪≫ₗ (LinearEquiv.arrowCongr e1.symm e2.symm) ≪≫ₗ LinearMap.toMatrix'
  have hΦlin : ∀ A, (Φ A).mulVecLin
      = e2.symm.toLinearMap.comp (A.mulVecLin.comp e1.toLinearMap) := by
    intro A
    have : Matrix.toLin' (Φ A) = e2.symm.toLinearMap.comp (A.mulVecLin.comp e1.toLinearMap) := by
      show Matrix.toLin' (LinearMap.toMatrix' _) = _
      rw [Matrix.toLin'_toMatrix']
      rfl
    exact this
  have hΦ : ∀ A v, Φ A *ᵥ v = e2.symm (A *ᵥ e1 v) := by
    intro A v
    exact LinearMap.congr_fun (hΦlin A) v
  have hΦrank : ∀ A, (Φ A).rank = A.rank := by
    intro A
    unfold Matrix.rank
    rw [hΦlin, LinearMap.range_comp, LinearEquiv.finrank_map_eq, LinearMap.range_comp,
      LinearEquiv.range, Submodule.map_top]
  have hΦ0 : Φ A0 = fromBlocks 1 0 0 0 := by
    apply ext_iff_mulVec.mpr
    intro v
    have h1 : A0 *ᵥ e1 v = e2 (Sum.elim (v ∘ Sum.inl) 0) := hf0e v
    rw [hΦ, h1, e2.symm_apply_apply, fromBlocks_mulVec]
    congr 1
    · simp
    · simp
  set S' := S.map Φ.toLinearMap with hS'
  have hdim : finrank ℂ S' = finrank ℂ S := LinearEquiv.finrank_map_eq Φ S
  have hJ : fromBlocks 1 0 0 0 ∈ S' := ⟨A0, hA0, hΦ0⟩
  have hS'r : ∀ A ∈ S', A.rank ≤ r := by
    rintro _ ⟨A, hA, rfl⟩
    show (Φ A).rank ≤ r
    rw [hΦrank]
    exact hS A hA
  obtain ⟨hbound, heqc⟩ := core S' hJ hS'r
  have hnr : r * r + r * k = n * r := by
    rw [← Nat.mul_add, show r + k = n by omega, mul_comm]
  have hmemS' : ∀ A ∈ S, Φ A ∈ S' := fun A hA => ⟨A, hA, rfl⟩
  have h22 : ∀ A ∈ S, (Φ A).toBlocks₂₂ = 0 := fun A hA =>
    (block_vanish S' hJ hS'r _ (hmemS' A hA)).1
  refine ⟨by omega, fun heq => ?_⟩
  rcases heqc (by omega) with h | h
  · refine Or.inl ?_
    let ι : (Fin r → ℂ) →ₗ[ℂ] (Fin r ⊕ Fin k → ℂ) :=
      sp.symm.toLinearMap.comp (LinearMap.inl ℂ _ _)
    have hι : Function.Injective ι := sp.symm.injective.comp LinearMap.inl_injective
    refine ⟨LinearMap.range (e2.toLinearMap.comp ι), ?_, ?_⟩
    · rw [LinearMap.finrank_range_of_inj (f := e2.toLinearMap.comp ι) (e2.injective.comp hι),
        finrank_fin_fun]
    · rintro A hA _ ⟨x, rfl⟩
      set v := e1.symm x with hv
      refine ⟨(Φ A *ᵥ v) ∘ Sum.inl, ?_⟩
      have h2 : (Φ A *ᵥ v) ∘ Sum.inr = 0 := by
        conv_lhs => rw [← fromBlocks_toBlocks (Φ A), fromBlocks_mulVec]
        rw [h _ (hmemS' A hA), h22 A hA, zero_mulVec, zero_mulVec, add_zero]
        rfl
      have h3 : ι ((Φ A *ᵥ v) ∘ Sum.inl) = Φ A *ᵥ v := by
        ext (i | i)
        · rfl
        · exact (congrFun h2 i).symm
      show e2 (ι ((Φ A *ᵥ v) ∘ Sum.inl)) = A *ᵥ x
      rw [h3, hΦ, e2.apply_symm_apply, hv, e1.apply_symm_apply]
  · refine Or.inr ?_
    let ι : (Fin k → ℂ) →ₗ[ℂ] (Fin r ⊕ Fin k → ℂ) :=
      sp.symm.toLinearMap.comp (LinearMap.inr ℂ _ _)
    have hι : Function.Injective ι := sp.symm.injective.comp LinearMap.inr_injective
    refine ⟨LinearMap.range (e1.toLinearMap.comp ι), ?_, ?_⟩
    · rw [LinearMap.finrank_range_of_inj (f := e1.toLinearMap.comp ι) (e1.injective.comp hι),
        finrank_fin_fun, hk]
    · rintro A hA _ ⟨y, rfl⟩
      have h1 : Φ A *ᵥ ι y = 0 := by
        have h2 : ι y ∘ Sum.inl = 0 := rfl
        have h3 : ι y ∘ Sum.inr = y := rfl
        conv_lhs => rw [← fromBlocks_toBlocks (Φ A), fromBlocks_mulVec]
        rw [h2, h3, h _ (hmemS' A hA), h22 A hA, mulVec_zero, mulVec_zero, zero_mulVec,
          zero_mulVec, add_zero]
        ext (i | i) <;> simp
      rw [hΦ] at h1
      have h4 := congrArg e2 h1
      rw [e2.apply_symm_apply, map_zero] at h4
      exact h4

theorem problem6 (n r : ℕ) (hr : r ≤ n)
    (S : Submodule ℂ (Matrix (Fin n) (Fin n) ℂ))
    (hS : ∀ A ∈ S, A.rank ≤ r) :
    Module.finrank ℂ S ≤ n * r ∧ (Module.finrank ℂ S = n * r →
      (∃ U : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ U = r ∧
        ∀ A ∈ S, LinearMap.range A.mulVecLin ≤ U) ∨
      (∃ W : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ W = n - r ∧
        ∀ A ∈ S, W ≤ LinearMap.ker A.mulVecLin)) := by
  classical
  -- the maximal rank occurring in `S`
  set P : ℕ → Prop := fun t => ∃ A ∈ S, A.rank = t with hP
  have hP0 : P 0 := ⟨0, S.zero_mem, rank_zero⟩
  set s := Nat.findGreatest P r with hs
  obtain ⟨A0, hA0, hrank⟩ : P s := Nat.findGreatest_spec (Nat.zero_le r) hP0
  have hsr : s ≤ r := Nat.findGreatest_le r
  have hSs : ∀ A ∈ S, A.rank ≤ s := fun A hA =>
    Nat.le_findGreatest (hS A hA) ⟨A, hA, rfl⟩
  have h := attained n s S hSs A0 hA0 hrank
  rcases hsr.lt_or_eq with hlt | heq
  · have h1 : n * s ≤ n * r := Nat.mul_le_mul_left n hsr
    refine ⟨h.1.trans h1, fun heq => ?_⟩
    have h2 : n * s < n * r := Nat.mul_lt_mul_of_pos_left hlt (by omega)
    have := h.1
    omega
  · rw [← heq]
    exact h
