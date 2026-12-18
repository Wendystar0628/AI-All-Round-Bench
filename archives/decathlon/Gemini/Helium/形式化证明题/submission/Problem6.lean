import Mathlib.LinearAlgebra.Matrix.Rank
import Mathlib.LinearAlgebra.Matrix.ToLin
import Mathlib.LinearAlgebra.Matrix.Adjugate
import Mathlib.LinearAlgebra.Matrix.Block
import Mathlib.LinearAlgebra.FiniteDimensional.Lemmas
import Mathlib.Analysis.Complex.Basic
import Mathlib.Topology.Instances.Matrix
import Mathlib.Tactic

open Matrix

private lemma isUnit_fromBlocks_lower_unitriangular {k m : ℕ}
    (L : Matrix (Fin m) (Fin k) ℂ) :
    fromBlocks (1 : Matrix (Fin k) (Fin k) ℂ) 0 L (1 : Matrix (Fin m) (Fin m) ℂ) *
    fromBlocks (1 : Matrix (Fin k) (Fin k) ℂ) 0 (-L) (1 : Matrix (Fin m) (Fin m) ℂ) = 1 := by
  rw [fromBlocks_multiply]
  simp [fromBlocks_one]

private lemma rank_fromBlocks_schur_eq {k m : ℕ}
    (M : Matrix (Fin k) (Fin k) ℂ) (Y : Matrix (Fin k) (Fin m) ℂ)
    (S : Matrix (Fin m) (Fin m) ℂ)
    (hM : IsUnit M.det) (hrank : (fromBlocks M Y 0 S).rank ≤ k) :
    S = 0 := by
  by_contra hS
  have hex : ∃ i j, S i j ≠ 0 := by
    by_contra hall; push Not at hall
    exact hS (Matrix.ext fun i j => hall i j)
  obtain ⟨i₀, j₀, hij⟩ := hex
  set B := fromBlocks M Y 0 S
  -- Construct k + 1 linearly independent rows of B (equivalently Bᵀ.mulVecLin applied to e_a)
  let idx : Fin (k + 1) → Fin k ⊕ Fin m :=
    Fin.snoc Sum.inl (Sum.inr i₀)
  have hli : LinearIndependent ℂ (fun a : Fin (k + 1) => B (idx a)) := by
    rw [Fintype.linearIndependent_iff]
    intro c hc
    have hc_sum : (∑ a : Fin k, c (Fin.castSucc a) • B (Sum.inl a)) +
        c (Fin.last k) • B (Sum.inr i₀) = 0 := by
      have h := Fin.sum_univ_castSucc (fun i : Fin (k + 1) => c i • B (idx i))
      rw [hc] at h
      simpa [idx] using h.symm
    -- Check first k coordinates: c_inlᵀ * M = 0
    have hM_zero : (fun a : Fin k => c (Fin.castSucc a)) ᵥ* M = 0 := by
      ext col
      have h := congr_fun hc_sum (Sum.inl col)
      simp only [Pi.add_apply, Pi.smul_apply, Pi.zero_apply, smul_eq_mul,
        Finset.sum_apply, B, fromBlocks_apply₁₁, fromBlocks_apply₂₁,
        Matrix.zero_apply, mul_zero, add_zero] at h
      simpa [Matrix.vecMul, dotProduct] using h
    have hc_inl : ∀ a : Fin k, c (Fin.castSucc a) = 0 := by
      have h1 : ((fun a : Fin k => c (Fin.castSucc a)) ᵥ* M) ᵥ* M⁻¹ = 0 := by
        rw [hM_zero, Matrix.zero_vecMul]
      rw [Matrix.vecMul_vecMul, Matrix.mul_nonsing_inv M hM, Matrix.vecMul_one] at h1
      intro a; exact congr_fun h1 a
    -- Check coordinate Sum.inr j₀: c (last k) * S i₀ j₀ = 0
    have hlast : c (Fin.last k) = 0 := by
      have h := congr_fun hc_sum (Sum.inr j₀)
      simp only [Pi.add_apply, Pi.smul_apply, Pi.zero_apply, smul_eq_mul,
        Finset.sum_apply, hc_inl, zero_mul, Finset.sum_const_zero, zero_add,
        B, fromBlocks_apply₂₂] at h
      exact (mul_eq_zero.mp h).resolve_right hij
    intro a
    refine Fin.lastCases hlast (fun b => hc_inl b) a
  -- Rows lie in range Bᵀ.mulVecLin, whose finrank = Bᵀ.rank = B.rank ≤ k
  have hmem : ∀ a : Fin (k + 1), B (idx a) ∈ LinearMap.range Bᵀ.mulVecLin := by
    intro a
    refine ⟨Pi.single (idx a) 1, ?_⟩
    ext col
    simp
  have hle : k + 1 ≤ Module.finrank ℂ (LinearMap.range Bᵀ.mulVecLin) := by
    have hli' : LinearIndependent ℂ
        (fun a : Fin (k + 1) => (⟨B (idx a), hmem a⟩ : LinearMap.range Bᵀ.mulVecLin)) := by
      rw [Fintype.linearIndependent_iff] at hli ⊢
      intro c hc
      exact hli c (by simpa using congr_arg Subtype.val hc)
    simpa using hli'.fintype_card_le_finrank
  have hrank_eq : Module.finrank ℂ (LinearMap.range Bᵀ.mulVecLin) = B.rank := by
    change Bᵀ.rank = B.rank
    exact Matrix.rank_transpose B
  omega

private lemma schur_zero {k m : ℕ}
    (A B : Matrix (Fin k) (Fin k) ℂ)
    (Y : Matrix (Fin k) (Fin m) ℂ) (Z : Matrix (Fin m) (Fin k) ℂ)
    (W : Matrix (Fin m) (Fin m) ℂ)
    (hA : IsUnit A.det)
    (hrank : ∀ t : ℝ,
      (fromBlocks (A + (t : ℂ) • B) ((t : ℂ) • Y) ((t : ℂ) • Z) ((t : ℂ) • W)).rank ≤ k) :
    W = 0 ∧ Z * A⁻¹ * Y = 0 := by
  -- Continuity of det(A + t B) and (A + t B)⁻¹ at t = 0
  have hdet_cont : Continuous (fun t : ℝ => (A + (t : ℂ) • B).det) := by
    refine Continuous.matrix_det ?_
    exact continuous_const.add (Complex.continuous_ofReal.smul continuous_const)
  have hdet_ne : (A + ((0 : ℝ) : ℂ) • B).det ≠ 0 := by
    simpa using hA.ne_zero
  have hnhds : ∀ᶠ t : ℝ in nhds 0, (A + (t : ℂ) • B).det ≠ 0 :=
    (isOpen_compl_singleton.preimage hdet_cont).mem_nhds hdet_ne
  have hinv_tend : Filter.Tendsto (fun t : ℝ => (A + (t : ℂ) • B)⁻¹) (nhds 0) (nhds A⁻¹) := by
    have hcont_at : ContinuousAt (fun t : ℝ => (A + (t : ℂ) • B)⁻¹) 0 := by
      have heq : (fun t : ℝ => (A + (t : ℂ) • B)⁻¹) =
          fun t : ℝ => ((A + (t : ℂ) • B).det)⁻¹ • (A + (t : ℂ) • B).adjugate := by
        ext t i j
        rw [Matrix.inv_def, Ring.inverse_eq_inv']
      rw [heq]
      refine (hdet_cont.continuousAt.inv₀ hdet_ne).smul ?_
      exact (continuous_const.add (Complex.continuous_ofReal.smul continuous_const)).matrix_adjugate.continuousAt
    simpa using hcont_at.tendsto
  have hschur_eq : ∀ᶠ t : ℝ in nhds 0,
      (t : ℂ) • W - (t : ℂ) ^ 2 • (Z * (A + (t : ℂ) • B)⁻¹ * Y) = 0 := by
    filter_upwards [hnhds] with t ht
    set M := A + (t : ℂ) • B
    have hM : IsUnit M.det := isUnit_iff_ne_zero.mpr ht
    set L : Matrix (Fin m) (Fin k) ℂ := -((t : ℂ) • Z * M⁻¹)
    set S : Matrix (Fin m) (Fin m) ℂ := (t : ℂ) • W - (t : ℂ) ^ 2 • (Z * M⁻¹ * Y)
    have hmul : fromBlocks (1 : Matrix (Fin k) (Fin k) ℂ) 0 L (1 : Matrix (Fin m) (Fin m) ℂ) *
        fromBlocks M ((t : ℂ) • Y) ((t : ℂ) • Z) ((t : ℂ) • W) =
        fromBlocks M ((t : ℂ) • Y) 0 S := by
      rw [fromBlocks_multiply]
      congr 1
      · simp
      · simp
      · have hZ : L * M = -((t : ℂ) • Z) := by
          dsimp only [L]
          rw [show (-((t : ℂ) • Z * M⁻¹)) * M = -(((t : ℂ) • Z * M⁻¹) * M) by
            ext i j
            simp only [Matrix.mul_apply, Matrix.neg_apply, Matrix.smul_apply, smul_eq_mul,
              neg_mul, Finset.sum_neg_distrib]]
          rw [Matrix.smul_mul, Matrix.smul_mul, Matrix.mul_assoc, Matrix.nonsing_inv_mul M hM, Matrix.mul_one]
        rw [hZ, Matrix.one_mul, neg_add_cancel]
      · have hZY : L * ((t : ℂ) • Y) = -((t : ℂ) ^ 2 • (Z * M⁻¹ * Y)) := by
          dsimp only [L]
          rw [show (-((t : ℂ) • Z * M⁻¹)) * ((t : ℂ) • Y) = -(((t : ℂ) • Z * M⁻¹) * ((t : ℂ) • Y)) by
            ext i j
            simp only [Matrix.mul_apply, Matrix.neg_apply, Matrix.smul_apply, smul_eq_mul,
              neg_mul, Finset.sum_neg_distrib]]
          rw [Matrix.smul_mul, Matrix.mul_smul, Matrix.smul_mul, smul_smul, ← sq]
        rw [hZY, Matrix.one_mul]
        dsimp only [S]
        rw [sub_eq_add_neg, add_comm]
    have hrank' : (fromBlocks M ((t : ℂ) • Y) 0 S).rank ≤ k := by
      rw [← hmul]
      exact (Matrix.rank_mul_le_right _ _).trans (hrank t)
    exact rank_fromBlocks_schur_eq M ((t : ℂ) • Y) S hM hrank'
  have hnhdsWithin : ∀ᶠ t : ℝ in nhdsWithin 0 {0}ᶜ,
      (t : ℂ) • W - (t : ℂ) ^ 2 • (Z * (A + (t : ℂ) • B)⁻¹ * Y) = 0 :=
    nhdsWithin_le_nhds hschur_eq
  have hW_ev : ∀ᶠ t : ℝ in nhdsWithin 0 {0}ᶜ,
      W = (t : ℂ) • (Z * (A + (t : ℂ) • B)⁻¹ * Y) := by
    filter_upwards [hnhdsWithin, self_mem_nhdsWithin] with t ht ht0
    have htc : (t : ℂ) ≠ 0 := Complex.ofReal_ne_zero.mpr ht0
    have h1 : (t : ℂ) • (W - (t : ℂ) • (Z * (A + (t : ℂ) • B)⁻¹ * Y)) = 0 := by
      rw [smul_sub, smul_smul, ← sq]; exact ht
    have h2 : W - (t : ℂ) • (Z * (A + (t : ℂ) • B)⁻¹ * Y) = 0 :=
      (smul_eq_zero.mp h1).resolve_left htc
    exact sub_eq_zero.mp h2
  have hprod_tend : Filter.Tendsto (fun t : ℝ => Z * (A + (t : ℂ) • B)⁻¹ * Y)
      (nhdsWithin 0 {0}ᶜ) (nhds (Z * A⁻¹ * Y)) := by
    have h1 : Filter.Tendsto (fun t : ℝ => Z * (A + (t : ℂ) • B)⁻¹ * Y) (nhds 0) (nhds (Z * A⁻¹ * Y)) := by
      have hc : Continuous (fun M : Matrix (Fin k) (Fin k) ℂ => Z * M * Y) :=
        continuous_pi fun i => continuous_pi fun j => by
          simp only [Matrix.mul_apply]; fun_prop
      exact (hc.tendsto A⁻¹).comp hinv_tend
    exact h1.mono_left nhdsWithin_le_nhds
  have hW_zero : W = 0 := by
    have hlim1 : Filter.Tendsto (fun _ : ℝ => W) (nhdsWithin 0 {0}ᶜ) (nhds W) := tendsto_const_nhds
    have hlim2 : Filter.Tendsto (fun t : ℝ => (t : ℂ) • (Z * (A + (t : ℂ) • B)⁻¹ * Y))
        (nhdsWithin 0 {0}ᶜ) (nhds ((0 : ℂ) • (Z * A⁻¹ * Y))) :=
      ((Complex.continuous_ofReal.tendsto 0).mono_left nhdsWithin_le_nhds).smul hprod_tend
    rw [zero_smul] at hlim2
    exact tendsto_nhds_unique (hlim1.congr' hW_ev) hlim2
  have hZAY_ev : ∀ᶠ t : ℝ in nhdsWithin 0 {0}ᶜ, Z * (A + (t : ℂ) • B)⁻¹ * Y = 0 := by
    filter_upwards [hW_ev, self_mem_nhdsWithin] with t ht ht0
    have htc : (t : ℂ) ≠ 0 := Complex.ofReal_ne_zero.mpr ht0
    rw [hW_zero] at ht
    exact (smul_eq_zero.mp ht.symm).resolve_left htc
  have hZAY_zero : Z * A⁻¹ * Y = 0 :=
    tendsto_nhds_unique (hprod_tend.congr' hZAY_ev) tendsto_const_nhds
  exact ⟨hW_zero, hZAY_zero⟩

private lemma flanders_normalized (k m : ℕ)
    (T : Submodule ℂ (Matrix (Fin k ⊕ Fin m) (Fin k ⊕ Fin m) ℂ))
    (hJ : fromBlocks (1 : Matrix (Fin k) (Fin k) ℂ) 0 0 0 ∈ T)
    (hT : ∀ B ∈ T, B.rank ≤ k) :
    Module.finrank ℂ T ≤ (k + m) * k ∧
    (∀ B ∈ T, B.toBlocks₂₂ = 0) ∧
    (Module.finrank ℂ T = (k + m) * k →
      (∀ B ∈ T, B.toBlocks₂₁ = 0) ∨ (∀ B ∈ T, B.toBlocks₁₂ = 0)) := by
  -- First show B.toBlocks₂₂ = 0 and B.toBlocks₂₁ * B.toBlocks₁₂ = 0 for all B ∈ T
  have hW_and_ZY : ∀ B ∈ T, B.toBlocks₂₂ = 0 ∧ B.toBlocks₂₁ * B.toBlocks₁₂ = 0 := by
    intro B hB
    have hr : ∀ t : ℝ, (fromBlocks (1 + (t : ℂ) • B.toBlocks₁₁) ((t : ℂ) • B.toBlocks₁₂)
        ((t : ℂ) • B.toBlocks₂₁) ((t : ℂ) • B.toBlocks₂₂)).rank ≤ k := by
      intro t
      have hmem : fromBlocks (1 : Matrix (Fin k) (Fin k) ℂ) 0 0 0 + (t : ℂ) • B ∈ T :=
        T.add_mem hJ (T.smul_mem (t : ℂ) hB)
      have heq : fromBlocks (1 : Matrix (Fin k) (Fin k) ℂ) 0 0 0 + (t : ℂ) • B =
          fromBlocks (1 + (t : ℂ) • B.toBlocks₁₁) ((t : ℂ) • B.toBlocks₁₂)
            ((t : ℂ) • B.toBlocks₂₁) ((t : ℂ) • B.toBlocks₂₂) := by
        ext (i | i) (j | j) <;> simp [fromBlocks, toBlocks₁₁, toBlocks₁₂, toBlocks₂₁, toBlocks₂₂]
      rw [← heq]; exact hT _ hmem
    have h := schur_zero 1 B.toBlocks₁₁ B.toBlocks₁₂ B.toBlocks₂₁ B.toBlocks₂₂
      (by simp) hr
    simpa using h
  have hW0 : ∀ B ∈ T, B.toBlocks₂₂ = 0 := fun B hB => (hW_and_ZY B hB).1
  have hZY0 : ∀ B ∈ T, B.toBlocks₂₁ * B.toBlocks₁₂ = 0 := fun B hB => (hW_and_ZY B hB).2
  -- Polarize: Z₁ * Y₂ + Z₂ * Y₁ = 0
  have hZY_pol : ∀ B₁ ∈ T, ∀ B₂ ∈ T,
      B₁.toBlocks₂₁ * B₂.toBlocks₁₂ + B₂.toBlocks₂₁ * B₁.toBlocks₁₂ = 0 := by
    intro B₁ h1 B₂ h2
    have hsum := hZY0 (B₁ + B₂) (T.add_mem h1 h2)
    have h1' := hZY0 B₁ h1
    have h2' := hZY0 B₂ h2
    have heq : (B₁ + B₂).toBlocks₂₁ * (B₁ + B₂).toBlocks₁₂ =
        B₁.toBlocks₂₁ * B₁.toBlocks₁₂ + B₂.toBlocks₂₁ * B₂.toBlocks₁₂ +
        (B₁.toBlocks₂₁ * B₂.toBlocks₁₂ + B₂.toBlocks₂₁ * B₁.toBlocks₁₂) := by
      change (B₁.toBlocks₂₁ + B₂.toBlocks₂₁) * (B₁.toBlocks₁₂ + B₂.toBlocks₁₂) = _
      rw [Matrix.add_mul, Matrix.mul_add, Matrix.mul_add]; abel
    rw [heq, h1', h2', add_zero, zero_add] at hsum
    exact hsum
  -- Define L j = { (col j of B.toBlocks₁₂, row j of B.toBlocks₂₁) | B ∈ T } ≤ (Fin k → ℂ) × (Fin k → ℂ)
  let φj : Fin m → T →ₗ[ℂ] (Fin k → ℂ) × (Fin k → ℂ) := fun j =>
    { toFun := fun B => (fun a => B.1.toBlocks₁₂ a j, fun a => B.1.toBlocks₂₁ j a)
      map_add' := fun B₁ B₂ => by ext a <;> rfl
      map_smul' := fun c B => by ext a <;> rfl }
  let L : Fin m → Submodule ℂ ((Fin k → ℂ) × (Fin k → ℂ)) := fun j => LinearMap.range (φj j)
  -- Each L j is totally isotropic for the nondegenerate symmetric pairing, so finrank (L j) ≤ k
  have hL_le : ∀ j : Fin m, Module.finrank ℂ (L j) ≤ k := by
    intro j
    let pair : ((Fin k → ℂ) × (Fin k → ℂ)) →ₗ[ℂ] (((Fin k → ℂ) × (Fin k → ℂ)) →ₗ[ℂ] ℂ) :=
      { toFun := fun p =>
          { toFun := fun q => (∑ a : Fin k, p.2 a * q.1 a) + (∑ a : Fin k, q.2 a * p.1 a)
            map_add' := fun q₁ q₂ => by
              simp only [Prod.fst_add, Prod.snd_add, Pi.add_apply, mul_add, add_mul,
                Finset.sum_add_distrib]
              ring
            map_smul' := fun c q => by
              simp only [Prod.smul_fst, Prod.smul_snd, Pi.smul_apply, smul_eq_mul,
                RingHom.id_apply]
              have h1 : ∑ a : Fin k, p.2 a * (c * q.1 a) = c * ∑ a : Fin k, p.2 a * q.1 a := by
                rw [Finset.mul_sum]; exact Finset.sum_congr rfl fun a _ => by ring
              have h2 : ∑ a : Fin k, c * q.2 a * p.1 a = c * ∑ a : Fin k, q.2 a * p.1 a := by
                rw [Finset.mul_sum]; exact Finset.sum_congr rfl fun a _ => by ring
              rw [h1, h2]; ring }
        map_add' := fun p₁ p₂ => by
          apply LinearMap.ext; intro q
          change (∑ a : Fin k, (p₁.2 a + p₂.2 a) * q.1 a) + (∑ a : Fin k, q.2 a * (p₁.1 a + p₂.1 a)) =
            ((∑ a : Fin k, p₁.2 a * q.1 a) + (∑ a : Fin k, q.2 a * p₁.1 a)) +
            ((∑ a : Fin k, p₂.2 a * q.1 a) + (∑ a : Fin k, q.2 a * p₂.1 a))
          simp only [mul_add, add_mul, Finset.sum_add_distrib]; ring
        map_smul' := fun c p => by
          apply LinearMap.ext; intro q
          change (∑ a : Fin k, (c * p.2 a) * q.1 a) + (∑ a : Fin k, q.2 a * (c * p.1 a)) =
            c * ((∑ a : Fin k, p.2 a * q.1 a) + (∑ a : Fin k, q.2 a * p.1 a))
          have h1 : ∑ a : Fin k, c * p.2 a * q.1 a = c * ∑ a : Fin k, p.2 a * q.1 a := by
            rw [Finset.mul_sum]; exact Finset.sum_congr rfl fun a _ => by ring
          have h2 : ∑ a : Fin k, q.2 a * (c * p.1 a) = c * ∑ a : Fin k, q.2 a * p.1 a := by
            rw [Finset.mul_sum]; exact Finset.sum_congr rfl fun a _ => by ring
          rw [h1, h2]; ring }
    -- Restrict pair to L j → (L j →ₗ ℂ)
    let ψ : ((Fin k → ℂ) × (Fin k → ℂ)) →ₗ[ℂ] (L j →ₗ[ℂ] ℂ) :=
      { toFun := fun p => (pair p).comp (L j).subtype
        map_add' := fun p₁ p₂ => by ext q; simp
        map_smul' := fun c p => by ext q; simp }
    have hψ_surj : Function.Surjective ψ := by
      have hinj_dual : Function.Injective pair := by
        intro p₁ p₂ hp
        have hsub : pair (p₁ - p₂) = 0 := by rw [map_sub, hp, sub_self]
        have h1 : ∀ a : Fin k, (p₁ - p₂).1 a = 0 := by
          intro a
          have := congr_arg (fun f => f (0, Pi.single a 1)) hsub
          simp [pair, Pi.single_apply] at this
          exact this
        have h2 : ∀ a : Fin k, (p₁ - p₂).2 a = 0 := by
          intro a
          have := congr_arg (fun f => f (Pi.single a 1, 0)) hsub
          simp [pair, Pi.single_apply] at this
          exact this
        exact sub_eq_zero.mp (Prod.ext (funext h1) (funext h2))
      have hpair_bij : Function.Bijective pair := by
        refine (LinearMap.injective_iff_surjective_of_finrank_eq_finrank ?_).mp hinj_dual |> fun h => ⟨hinj_dual, h⟩
        simp [Subspace.dual_finrank_eq]
      intro f
      have : f ∈ LinearMap.range (LinearMap.dualMap (L j).subtype) := by
        have hsurj : Function.Surjective (LinearMap.dualMap (L j).subtype) :=
          LinearMap.dualMap_surjective_of_injective (Submodule.injective_subtype _)
        exact hsurj f
      obtain ⟨g, hg⟩ := this
      obtain ⟨p, hp⟩ := hpair_bij.2 g
      exact ⟨p, by ext q; change (pair p) q.1 = f q; rw [hp]; exact congr_arg (fun h => h q) hg⟩
    have hker : L j ≤ LinearMap.ker ψ := by
      intro p hp
      obtain ⟨⟨B₁, hB₁⟩, rfl⟩ := hp
      ext ⟨q, hq⟩
      obtain ⟨⟨B₂, hB₂⟩, rfl⟩ := hq
      have hpol := congr_fun (congr_fun (hZY_pol B₁ hB₁ B₂ hB₂) j) j
      simpa [ψ, pair, φj, Matrix.mul_apply] using hpol
    have h1 := LinearMap.finrank_range_add_finrank_ker ψ
    rw [LinearMap.range_eq_top.mpr hψ_surj, finrank_top, Subspace.dual_finrank_eq] at h1
    have h2 : Module.finrank ℂ (L j) ≤ Module.finrank ℂ (LinearMap.ker ψ) :=
      Submodule.finrank_mono hker
    have hdom : Module.finrank ℂ ((Fin k → ℂ) × (Fin k → ℂ)) = 2 * k := by
      simp [Module.finrank_prod]; ring
    omega
  -- Global map Φ : T →ₗ ∏ j, (Fin k → ℂ) × (Fin k → ℂ)
  let Φ : T →ₗ[ℂ] (Fin m → (Fin k → ℂ) × (Fin k → ℂ)) :=
    LinearMap.pi φj
  have hrange_le : Module.finrank ℂ (LinearMap.range Φ) ≤ m * k := by
    have hsub : LinearMap.range Φ ≤ Submodule.pi Set.univ L := by
      rintro x ⟨B, rfl⟩ j _
      exact ⟨B, rfl⟩
    calc Module.finrank ℂ (LinearMap.range Φ)
        ≤ Module.finrank ℂ (Submodule.pi Set.univ L) := Submodule.finrank_mono hsub
      _ = ∑ j : Fin m, Module.finrank ℂ (L j) := by
          have e : Submodule.pi Set.univ L ≃ₗ[ℂ] (∀ j : Fin m, L j) :=
            { toFun := fun x j => ⟨x.1 j, x.2 j (Set.mem_univ j)⟩
              invFun := fun f => ⟨fun j => (f j).1, fun j _ => (f j).2⟩
              map_add' := fun _ _ => rfl
              map_smul' := fun _ _ => rfl
              left_inv := fun _ => rfl
              right_inv := fun _ => rfl }
          rw [e.finrank_eq, Module.finrank_pi_fintype]
      _ ≤ ∑ _j : Fin m, k := Finset.sum_le_sum fun j _ => hL_le j
      _ = m * k := by simp
  -- Map ker Φ injectively into Matrix (Fin k) (Fin k) ℂ via toBlocks₁₁
  let κ : LinearMap.ker Φ →ₗ[ℂ] Matrix (Fin k) (Fin k) ℂ :=
    { toFun := fun B => B.1.1.toBlocks₁₁
      map_add' := fun _ _ => rfl
      map_smul' := fun _ _ => rfl }
  have hκ_inj : Function.Injective κ := by
    intro ⟨⟨B₁, hB₁⟩, hker₁⟩ ⟨⟨B₂, hB₂⟩, hker₂⟩ heq
    apply Subtype.ext; apply Subtype.ext
    ext (i | i) (j | j)
    · exact congr_fun (congr_fun heq i) j
    · have h1 : B₁.toBlocks₁₂ i j = 0 := congr_fun (congr_arg Prod.fst (congr_fun hker₁ j)) i
      have h2 : B₂.toBlocks₁₂ i j = 0 := congr_fun (congr_arg Prod.fst (congr_fun hker₂ j)) i
      change B₁.toBlocks₁₂ i j = B₂.toBlocks₁₂ i j; rw [h1, h2]
    · have h1 : B₁.toBlocks₂₁ i j = 0 := congr_fun (congr_arg Prod.snd (congr_fun hker₁ i)) j
      have h2 : B₂.toBlocks₂₁ i j = 0 := congr_fun (congr_arg Prod.snd (congr_fun hker₂ i)) j
      change B₁.toBlocks₂₁ i j = B₂.toBlocks₂₁ i j; rw [h1, h2]
    · change B₁.toBlocks₂₂ i j = B₂.toBlocks₂₂ i j
      rw [hW0 B₁ hB₁, hW0 B₂ hB₂]
  have hker_le : Module.finrank ℂ (LinearMap.ker Φ) ≤ k * k := by
    have := LinearMap.finrank_le_finrank_of_injective hκ_inj
    simpa [Module.finrank_matrix] using this
  have hrank_null := LinearMap.finrank_range_add_finrank_ker Φ
  have hbound : Module.finrank ℂ T ≤ (k + m) * k := by nlinarith
  refine ⟨hbound, hW0, fun heq => ?_⟩
  -- Equality forces κ surjective, so all fromBlocks X 0 0 0 ∈ T
  have hker_eq : Module.finrank ℂ (LinearMap.ker Φ) = k * k := by nlinarith
  have hκ_surj : Function.Surjective κ := by
    have hfr_rng : Module.finrank ℂ (LinearMap.range κ) = Module.finrank ℂ (Matrix (Fin k) (Fin k) ℂ) := by
      rw [LinearMap.finrank_range_of_inj hκ_inj, hker_eq, Module.finrank_matrix, Fintype.card_fin,
        Module.finrank_self, mul_one]
    exact LinearMap.range_eq_top.mp (Submodule.eq_top_of_finrank_eq hfr_rng)
  have hX_mem : ∀ X : Matrix (Fin k) (Fin k) ℂ, fromBlocks X 0 0 0 ∈ T := by
    intro X
    obtain ⟨⟨⟨B, hB⟩, hker⟩, hBX⟩ := hκ_surj X
    have hBeq : B = fromBlocks X 0 0 0 := by
      ext (i | i) (j | j)
      · exact congr_fun (congr_fun hBX i) j
      · exact congr_fun (congr_arg Prod.fst (congr_fun hker j)) i
      · exact congr_fun (congr_arg Prod.snd (congr_fun hker i)) j
      · exact congr_fun (congr_fun (hW0 B hB) i) j
    exact hBeq ▸ hB
  -- Now for all B ∈ T, B.toBlocks₂₁ = 0 ∨ B.toBlocks₁₂ = 0
  have heither : ∀ B ∈ T, B.toBlocks₂₁ = 0 ∨ B.toBlocks₁₂ = 0 := by
    intro B hB
    by_contra hboth
    push Not at hboth
    obtain ⟨hZne, hYne⟩ := hboth
    have hexZ : ∃ i a, B.toBlocks₂₁ i a ≠ 0 := by
      by_contra h; push Not at h; exact hZne (Matrix.ext h)
    have hexY : ∃ b j, B.toBlocks₁₂ b j ≠ 0 := by
      by_contra h; push Not at h; exact hYne (Matrix.ext h)
    obtain ⟨i, a, hZia⟩ := hexZ
    obtain ⟨b, j, hYbj⟩ := hexY
    -- Apply schur_zero with A = 1 + E_{ab}
    set E : Matrix (Fin k) (Fin k) ℂ := Matrix.single a b 1
    set A : Matrix (Fin k) (Fin k) ℂ := 1 + E
    have hA_det : IsUnit A.det := by
      by_cases hab : a = b
      · subst hab
        have hdiag : A = Matrix.diagonal (fun x : Fin k => if x = a then (2 : ℂ) else 1) := by
          ext x y; by_cases hx : x = y
          · subst hx; by_cases hxa : x = a <;> simp [A, E, Matrix.single, hxa, Ne.symm]
            norm_num
          · simp only [A, E, Matrix.add_apply, Matrix.one_apply_ne hx, Matrix.single_apply,
              Matrix.diagonal_apply_ne _ hx, zero_add]
            split_ifs with h1
            · exfalso; exact hx (h1.1.symm.trans h1.2)
            · rfl
        rw [hdiag, Matrix.det_diagonal]
        refine isUnit_iff_ne_zero.mpr (Finset.prod_ne_zero_iff.mpr fun x _ => ?_)
        split_ifs <;> norm_num
      · have hinv : A * (1 - E) = 1 := by
          have hEE : E * E = 0 := by
            ext x y; simp only [E, Matrix.mul_apply, Matrix.single_apply, Matrix.zero_apply]
            refine Finset.sum_eq_zero fun c _ => ?_
            split_ifs with h1 h2
            · exfalso; exact hab (h2.1.trans h1.2.symm)
            · simp
            · simp
            · simp
          calc (1 + E) * (1 - E) = 1 - E * E := by noncomm_ring
            _ = 1 := by rw [hEE, sub_zero]
        exact isUnit_iff_exists_inv.mpr ⟨(1 - E).det, by rw [← Matrix.det_mul, hinv, Matrix.det_one]⟩
    have hrank_A : ∀ t : ℝ, (fromBlocks (A + (t : ℂ) • B.toBlocks₁₁) ((t : ℂ) • B.toBlocks₁₂)
        ((t : ℂ) • B.toBlocks₂₁) ((t : ℂ) • B.toBlocks₂₂)).rank ≤ k := by
      intro t
      have hmem : fromBlocks A 0 0 0 + (t : ℂ) • B ∈ T :=
        T.add_mem (hX_mem A) (T.smul_mem (t : ℂ) hB)
      have heq : fromBlocks A 0 0 0 + (t : ℂ) • B =
          fromBlocks (A + (t : ℂ) • B.toBlocks₁₁) ((t : ℂ) • B.toBlocks₁₂)
            ((t : ℂ) • B.toBlocks₂₁) ((t : ℂ) • B.toBlocks₂₂) := by
        ext (x | x) (y | y) <;> simp [fromBlocks, toBlocks₁₁, toBlocks₁₂, toBlocks₂₁, toBlocks₂₂]
      rw [← heq]; exact hT _ hmem
    have hZAY : B.toBlocks₂₁ * A⁻¹ * B.toBlocks₁₂ = 0 :=
      (schur_zero A B.toBlocks₁₁ B.toBlocks₁₂ B.toBlocks₂₁ B.toBlocks₂₂ hA_det hrank_A).2
    have hEE : E * E = if a = b then E else 0 := by
      ext x y; simp only [E, Matrix.mul_apply, Matrix.single_apply]
      split_ifs with h1
      · subst h1
        rw [Finset.sum_eq_single a]
        · split_ifs <;> simp_all
        · intro c _ hca; simp [Ne.symm hca]
        · intro h; exact absurd (Finset.mem_univ a) h
      · refine Finset.sum_eq_zero fun c _ => ?_
        split_ifs with h2 h3
        · exfalso; exact h1 (h3.1.trans h2.2.symm)
        · simp
        · simp
        · simp
    have hAinv_sub : ∃ c : ℂ, c ≠ 0 ∧ A⁻¹ = 1 - c • E := by
      by_cases hab : a = b
      · refine ⟨1 / 2, by norm_num, ?_⟩
        have hmul : A * (1 - (1 / 2 : ℂ) • E) = 1 := by
          have hE2 : E * E = E := by simpa [hab] using hEE
          calc (1 + E) * (1 - (1 / 2 : ℂ) • E)
              = 1 + E - (1 / 2 : ℂ) • E - (1 / 2 : ℂ) • (E * E) := by
                  simp only [mul_sub, add_mul, one_mul, mul_one, mul_smul_comm, smul_add]; abel
            _ = 1 + (1 - (1 / 2 : ℂ) - (1 / 2 : ℂ)) • E := by
                  rw [hE2, sub_smul, sub_smul, one_smul]; abel
            _ = 1 := by norm_num
        exact Matrix.inv_eq_right_inv hmul
      · refine ⟨1, one_ne_zero, ?_⟩
        have hmul : A * (1 - (1 : ℂ) • E) = 1 := by
          have hE2 : E * E = 0 := by simpa [hab] using hEE
          calc (1 + E) * (1 - (1 : ℂ) • E)
              = 1 - E * E := by simp [one_smul]; noncomm_ring
            _ = 1 := by rw [hE2, sub_zero]
        exact Matrix.inv_eq_right_inv hmul
    obtain ⟨c, hc_ne, hAinv⟩ := hAinv_sub
    rw [hAinv, Matrix.mul_sub, Matrix.sub_mul, Matrix.mul_one, hZY0 B hB, zero_sub,
      neg_eq_zero, Matrix.mul_smul, Matrix.smul_mul] at hZAY
    have hZEY : B.toBlocks₂₁ * E * B.toBlocks₁₂ = 0 :=
      (smul_eq_zero.mp hZAY).resolve_left hc_ne
    have hent := congr_fun (congr_fun hZEY i) j
    have hcalc : (B.toBlocks₂₁ * E * B.toBlocks₁₂) i j = B.toBlocks₂₁ i a * B.toBlocks₁₂ b j := by
      simp only [E, Matrix.mul_apply, Matrix.single_apply]
      rw [Finset.sum_eq_single b]
      · rw [Finset.sum_eq_single a]
        · simp
        · intro x _ hxa; simp [Ne.symm hxa]
        · intro h; exact absurd (Finset.mem_univ a) h
      · intro x _ hxb
        rw [Finset.sum_eq_zero fun c _ => by simp [Ne.symm hxb], zero_mul]
      · intro h; exact absurd (Finset.mem_univ b) h
    rw [hcalc] at hent
    exact mul_ne_zero hZia hYbj hent
  -- Vector space cannot be the union of two proper subspaces
  by_contra hnot
  push Not at hnot
  obtain ⟨⟨B₁, hB₁, hZ₁⟩, ⟨B₂, hB₂, hY₂⟩⟩ := hnot
  have hY₁ : B₁.toBlocks₁₂ = 0 := (heither B₁ hB₁).resolve_left hZ₁
  have hZ₂ : B₂.toBlocks₂₁ = 0 := (heither B₂ hB₂).resolve_right hY₂
  rcases heither (B₁ + B₂) (T.add_mem hB₁ hB₂) with hZsum | hYsum
  · apply hZ₁
    have : (B₁ + B₂).toBlocks₂₁ = B₁.toBlocks₂₁ + B₂.toBlocks₂₁ := rfl
    rw [this, hZ₂, add_zero] at hZsum; exact hZsum
  · apply hY₂
    have : (B₁ + B₂).toBlocks₁₂ = B₁.toBlocks₁₂ + B₂.toBlocks₁₂ := rfl
    rw [this, hY₁, zero_add] at hYsum; exact hYsum

theorem problem6 (n r : ℕ) (hr : r ≤ n)
    (S : Submodule ℂ (Matrix (Fin n) (Fin n) ℂ))
    (hS : ∀ A ∈ S, A.rank ≤ r) :
    Module.finrank ℂ S ≤ n * r ∧ (Module.finrank ℂ S = n * r →
      (∃ U : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ U = r ∧
        ∀ A ∈ S, LinearMap.range A.mulVecLin ≤ U) ∨
      (∃ W : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ W = n - r ∧
        ∀ A ∈ S, W ≤ LinearMap.ker A.mulVecLin)) := by
  -- Find maximum rank k attained in S
  classical
  let ranks : Finset ℕ := (Finset.range (r + 1)).filter fun k => ∃ A ∈ S, A.rank = k
  have hranks_ne : ranks.Nonempty :=
    ⟨0, Finset.mem_filter.mpr ⟨Finset.mem_range.mpr (by omega), 0, S.zero_mem, Matrix.rank_zero⟩⟩
  set k := ranks.max' hranks_ne
  have hk_mem : k ∈ ranks := Finset.max'_mem ranks hranks_ne
  have hk_le_r : k ≤ r := Nat.lt_succ_iff.mp (Finset.mem_range.mp (Finset.mem_filter.mp hk_mem).1)
  obtain ⟨A₀, hA₀, hA₀_rank⟩ := (Finset.mem_filter.mp hk_mem).2
  have hS_k : ∀ A ∈ S, A.rank ≤ k := by
    intro A hA
    have hmem : A.rank ∈ ranks :=
      Finset.mem_filter.mpr ⟨Finset.mem_range.mpr (Nat.lt_succ_of_le (hS A hA)), A, hA, rfl⟩
    exact Finset.le_max' ranks A.rank hmem
  -- Handle k = 0 and k = n
  by_cases hk0 : k = 0
  · have hS0 : S = ⊥ := by
      ext A; simp only [Submodule.mem_bot]
      constructor
      · intro hA
        have hr0 : A.rank = 0 := by have := hS_k A hA; omega
        have hker : Module.finrank ℂ (LinearMap.range A.mulVecLin) = 0 := hr0
        have hbot : LinearMap.range A.mulVecLin = ⊥ := Submodule.finrank_eq_zero.mp hker
        ext i j
        have : A.mulVecLin (Pi.single j 1) ∈ LinearMap.range A.mulVecLin := ⟨Pi.single j 1, rfl⟩
        rw [hbot, Submodule.mem_bot] at this
        have := congr_fun this i
        simpa [Matrix.mulVec, dotProduct, Pi.single_apply] using this
      · rintro rfl; exact S.zero_mem
    rw [hS0, finrank_bot]
    refine ⟨Nat.zero_le _, fun heq => ?_⟩
    have hr0 : r = 0 := by
      rcases mul_eq_zero.mp heq.symm with hn0 | hr0
      · omega
      · exact hr0
    left
    refine ⟨⊥, by simp [hr0], fun A hA => ?_⟩
    rw [(Submodule.mem_bot ℂ).mp hA]
    simp
  by_cases hkn : k = n
  · have hrn : r = n := by omega
    refine ⟨?_, fun _ => Or.inl ⟨⊤, by simp [hrn], fun _ _ => le_top⟩⟩
    have := Submodule.finrank_le S
    simpa [Module.finrank_matrix, hrn] using this
  -- Now 1 ≤ k < n
  set m := n - k
  have hkm : k + m = n := by omega
  -- Construct bases e₁ (domain) and e₂ (codomain) putting A₀ into fromBlocks 1 0 0 0
  set K₀ := LinearMap.ker A₀.mulVecLin
  set R₀ := LinearMap.range A₀.mulVecLin
  have hR₀_dim : Module.finrank ℂ R₀ = k := hA₀_rank
  have hK₀_dim : Module.finrank ℂ K₀ = m := by
    have := LinearMap.finrank_range_add_finrank_ker A₀.mulVecLin
    change Module.finrank ℂ R₀ + Module.finrank ℂ K₀ = Module.finrank ℂ (Fin n → ℂ) at this
    simp only [Module.finrank_pi, Fintype.card_fin] at this
    omega
  obtain ⟨V₀, hV₀_compl⟩ := Submodule.exists_isCompl K₀
  have hV₀_dim : Module.finrank ℂ V₀ = k := by
    have := Submodule.finrank_sup_add_finrank_inf_eq V₀ K₀
    rw [hV₀_compl.symm.sup_eq_top, hV₀_compl.symm.inf_eq_bot, finrank_top, finrank_bot,
      add_zero] at this
    simp only [Module.finrank_pi, Fintype.card_fin] at this
    omega
  obtain ⟨U₁, hU₁_compl⟩ := Submodule.exists_isCompl R₀
  have hU₁_dim : Module.finrank ℂ U₁ = m := by
    have := Submodule.finrank_sup_add_finrank_inf_eq R₀ U₁
    rw [hU₁_compl.sup_eq_top, hU₁_compl.inf_eq_bot, finrank_top, finrank_bot,
      add_zero] at this
    simp only [Module.finrank_pi, Fintype.card_fin] at this
    omega
  let bV := (Module.finBasis ℂ V₀).reindex (finCongr hV₀_dim)
  let bK := (Module.finBasis ℂ K₀).reindex (finCongr hK₀_dim)
  let bU := (Module.finBasis ℂ U₁).reindex (finCongr hU₁_dim)
  -- Build domain basis e₁ : Basis (Fin k ⊕ Fin m) ℂ (Fin n → ℂ)
  let e₁_equiv : (Fin k ⊕ Fin m → ℂ) ≃ₗ[ℂ] (Fin n → ℂ) :=
    LinearEquiv.ofBijective
      { toFun := fun c => (∑ i : Fin k, c (Sum.inl i) • (bV i).1) +
            (∑ j : Fin m, c (Sum.inr j) • (bK j).1)
        map_add' := fun c₁ c₂ => by
          simp only [Pi.add_apply, add_smul, Finset.sum_add_distrib]; abel
        map_smul' := fun t c => by
          simp only [Pi.smul_apply, smul_eq_mul, mul_smul, ← Finset.smul_sum, RingHom.id_apply, smul_add] }
      (by
        let f₁ : (Fin k ⊕ Fin m → ℂ) →ₗ[ℂ] (Fin n → ℂ) :=
          { toFun := fun c => (∑ i : Fin k, c (Sum.inl i) • (bV i).1) +
                (∑ j : Fin m, c (Sum.inr j) • (bK j).1)
            map_add' := fun c₁ c₂ => by
              simp only [Pi.add_apply, add_smul, Finset.sum_add_distrib]; abel
            map_smul' := fun t c => by
              simp only [Pi.smul_apply, smul_eq_mul, mul_smul, ← Finset.smul_sum, RingHom.id_apply, smul_add] }
        have hinj : Function.Injective f₁ := by
          intro c₁ c₂ hc
          have hsub : (∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • (bV i).1) +
              (∑ j : Fin m, (c₁ - c₂) (Sum.inr j) • (bK j).1) = 0 := by
            have := sub_eq_zero.mpr hc
            simp only [f₁, LinearMap.coe_mk, AddHom.coe_mk] at this
            simp only [Pi.sub_apply, sub_smul, Finset.sum_sub_distrib]
            abel_nf at this ⊢; exact this
          have hv_mem : ∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • (bV i).1 ∈ V₀ :=
            Submodule.sum_mem _ fun i _ => V₀.smul_mem _ (bV i).2
          have hk_mem' : ∑ j : Fin m, (c₁ - c₂) (Sum.inr j) • (bK j).1 ∈ K₀ :=
            Submodule.sum_mem _ fun j _ => K₀.smul_mem _ (bK j).2
          have hv0 : ∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • (bV i).1 = 0 := by
            have hmem : ∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • (bV i).1 ∈ V₀ ⊓ K₀ :=
              ⟨hv_mem, by
                have : ∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • (bV i).1 =
                    -(∑ j : Fin m, (c₁ - c₂) (Sum.inr j) • (bK j).1) := eq_neg_of_add_eq_zero_left hsub
                rw [this]; exact K₀.neg_mem hk_mem'⟩
            rw [hV₀_compl.symm.inf_eq_bot, Submodule.mem_bot] at hmem; exact hmem
          have hk0' : ∑ j : Fin m, (c₁ - c₂) (Sum.inr j) • (bK j).1 = 0 := by
            rw [hv0, zero_add] at hsub; exact hsub
          have hc1 : ∀ i : Fin k, (c₁ - c₂) (Sum.inl i) = 0 := by
            have hli := bV.linearIndependent
            rw [Fintype.linearIndependent_iff] at hli
            exact hli _ (Subtype.ext (by simpa using hv0))
          have hc2 : ∀ j : Fin m, (c₁ - c₂) (Sum.inr j) = 0 := by
            have hli := bK.linearIndependent
            rw [Fintype.linearIndependent_iff] at hli
            exact hli _ (Subtype.ext (by simpa using hk0'))
          ext (i | j)
          · exact sub_eq_zero.mp (hc1 i)
          · exact sub_eq_zero.mp (hc2 j)
        have hsurj : Function.Surjective f₁ := by
          have hfr : Module.finrank ℂ (LinearMap.range f₁) = Module.finrank ℂ (Fin n → ℂ) := by
            rw [LinearMap.finrank_range_of_inj hinj]
            simp [Fintype.card_sum, hkm]
          exact LinearMap.range_eq_top.mp (Submodule.eq_top_of_finrank_eq hfr)
        exact ⟨hinj, hsurj⟩)
  -- Build codomain basis e₂ : Basis (Fin k ⊕ Fin m) ℂ (Fin n → ℂ) using A₀(bV i) and bU j
  let e₂_equiv : (Fin k ⊕ Fin m → ℂ) ≃ₗ[ℂ] (Fin n → ℂ) :=
    LinearEquiv.ofBijective
      { toFun := fun c => (∑ i : Fin k, c (Sum.inl i) • A₀.mulVecLin (bV i).1) +
            (∑ j : Fin m, c (Sum.inr j) • (bU j).1)
        map_add' := fun c₁ c₂ => by
          simp only [Pi.add_apply, add_smul, Finset.sum_add_distrib]; abel
        map_smul' := fun t c => by
          simp only [Pi.smul_apply, smul_eq_mul, mul_smul, ← Finset.smul_sum, RingHom.id_apply, smul_add] }
      (by
        let f₂ : (Fin k ⊕ Fin m → ℂ) →ₗ[ℂ] (Fin n → ℂ) :=
          { toFun := fun c => (∑ i : Fin k, c (Sum.inl i) • A₀.mulVecLin (bV i).1) +
                (∑ j : Fin m, c (Sum.inr j) • (bU j).1)
            map_add' := fun c₁ c₂ => by
              simp only [Pi.add_apply, add_smul, Finset.sum_add_distrib]; abel
            map_smul' := fun t c => by
              simp only [Pi.smul_apply, smul_eq_mul, mul_smul, ← Finset.smul_sum, RingHom.id_apply, smul_add] }
        have hinj : Function.Injective f₂ := by
          intro c₁ c₂ hc
          have hsub : (∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • A₀.mulVecLin (bV i).1) +
              (∑ j : Fin m, (c₁ - c₂) (Sum.inr j) • (bU j).1) = 0 := by
            have := sub_eq_zero.mpr hc
            simp only [f₂, LinearMap.coe_mk, AddHom.coe_mk] at this
            simp only [Pi.sub_apply, sub_smul, Finset.sum_sub_distrib]
            abel_nf at this ⊢; exact this
          have hr_mem : ∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • A₀.mulVecLin (bV i).1 ∈ R₀ :=
            Submodule.sum_mem _ fun i _ => R₀.smul_mem _ ⟨(bV i).1, rfl⟩
          have hu_mem : ∑ j : Fin m, (c₁ - c₂) (Sum.inr j) • (bU j).1 ∈ U₁ :=
            Submodule.sum_mem _ fun j _ => U₁.smul_mem _ (bU j).2
          have hr0 : ∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • A₀.mulVecLin (bV i).1 = 0 := by
            have hmem : ∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • A₀.mulVecLin (bV i).1 ∈ R₀ ⊓ U₁ :=
              ⟨hr_mem, by
                have : ∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • A₀.mulVecLin (bV i).1 =
                    -(∑ j : Fin m, (c₁ - c₂) (Sum.inr j) • (bU j).1) := eq_neg_of_add_eq_zero_left hsub
                rw [this]; exact U₁.neg_mem hu_mem⟩
            rw [hU₁_compl.inf_eq_bot, Submodule.mem_bot] at hmem; exact hmem
          have hu0 : ∑ j : Fin m, (c₁ - c₂) (Sum.inr j) • (bU j).1 = 0 := by
            rw [hr0, zero_add] at hsub; exact hsub
          have hv_ker : ∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • (bV i).1 ∈ V₀ ⊓ K₀ :=
            ⟨Submodule.sum_mem _ fun i _ => V₀.smul_mem _ (bV i).2, by
              show ∑ i : Fin k, (c₁ - c₂) (Sum.inl i) • (bV i).1 ∈ LinearMap.ker A₀.mulVecLin
              rw [LinearMap.mem_ker, map_sum]
              simpa [map_smul] using hr0⟩
          rw [hV₀_compl.symm.inf_eq_bot, Submodule.mem_bot] at hv_ker
          have hc1 : ∀ i : Fin k, (c₁ - c₂) (Sum.inl i) = 0 := by
            have hli := bV.linearIndependent
            rw [Fintype.linearIndependent_iff] at hli
            exact hli _ (Subtype.ext (by simpa using hv_ker))
          have hc2 : ∀ j : Fin m, (c₁ - c₂) (Sum.inr j) = 0 := by
            have hli := bU.linearIndependent
            rw [Fintype.linearIndependent_iff] at hli
            exact hli _ (Subtype.ext (by simpa using hu0))
          ext (i | j)
          · exact sub_eq_zero.mp (hc1 i)
          · exact sub_eq_zero.mp (hc2 j)
        have hsurj : Function.Surjective f₂ := by
          have hfr : Module.finrank ℂ (LinearMap.range f₂) = Module.finrank ℂ (Fin n → ℂ) := by
            rw [LinearMap.finrank_range_of_inj hinj]
            simp [Fintype.card_sum, hkm]
          exact LinearMap.range_eq_top.mp (Submodule.eq_top_of_finrank_eq hfr)
        exact ⟨hinj, hsurj⟩)
  -- Linear equivalence Ψ : Matrix (Fin n) (Fin n) ℂ ≃ₗ Matrix (Fin k ⊕ Fin m) (Fin k ⊕ Fin m) ℂ
  let Ψ : Matrix (Fin n) (Fin n) ℂ ≃ₗ[ℂ] Matrix (Fin k ⊕ Fin m) (Fin k ⊕ Fin m) ℂ :=
    (Matrix.toLin' (R := ℂ) (m := Fin n) (n := Fin n)).trans <|
      (LinearEquiv.arrowCongr e₁_equiv.symm e₂_equiv.symm).trans <|
        Matrix.toLin'.symm
  have hΨ_mulVec : ∀ (A : Matrix (Fin n) (Fin n) ℂ) (c : Fin k ⊕ Fin m → ℂ),
      (Ψ A).mulVecLin c = e₂_equiv.symm (A.mulVecLin (e₁_equiv c)) := by
    intro A c
    simp [Ψ, Matrix.toLin'_apply]
  have hΨ_rank : ∀ A : Matrix (Fin n) (Fin n) ℂ, (Ψ A).rank = A.rank := by
    intro A
    change Module.finrank ℂ (LinearMap.range (Ψ A).mulVecLin) =
      Module.finrank ℂ (LinearMap.range A.mulVecLin)
    have hrng : LinearMap.range (Ψ A).mulVecLin =
        (LinearMap.range A.mulVecLin).map e₂_equiv.symm.toLinearMap := by
      ext y
      constructor
      · rintro ⟨c, rfl⟩
        rw [hΨ_mulVec]
        exact ⟨A.mulVecLin (e₁_equiv c), ⟨e₁_equiv c, rfl⟩, rfl⟩
      · rintro ⟨_, ⟨x, rfl⟩, rfl⟩
        exact ⟨e₁_equiv.symm x, by rw [hΨ_mulVec, e₁_equiv.apply_symm_apply]; rfl⟩
    rw [hrng]
    exact LinearEquiv.finrank_map_eq e₂_equiv.symm _
  have hΨ_A0 : Ψ A₀ = fromBlocks (1 : Matrix (Fin k) (Fin k) ℂ) 0 0 0 := by
    have hmul : ∀ c : Fin k ⊕ Fin m → ℂ,
        (Ψ A₀).mulVecLin c = (fromBlocks (1 : Matrix (Fin k) (Fin k) ℂ) 0 0 0).mulVecLin c := by
      intro c
      rw [hΨ_mulVec]
      apply e₂_equiv.injective
      rw [e₂_equiv.apply_symm_apply]
      have h1 : A₀.mulVecLin (e₁_equiv c) =
          ∑ i : Fin k, c (Sum.inl i) • A₀.mulVecLin (bV i).1 := by
        change A₀.mulVecLin ((∑ i : Fin k, c (Sum.inl i) • (bV i).1) +
            (∑ j : Fin m, c (Sum.inr j) • (bK j).1)) = _
        rw [map_add, map_sum, map_sum]
        have hker0 : ∑ j : Fin m, A₀.mulVecLin (c (Sum.inr j) • (bK j).1) = 0 :=
          Finset.sum_eq_zero fun j _ => by
            rw [map_smul, (bK j).2, smul_zero]
        rw [hker0, add_zero]
        simp [map_smul]
      rw [h1]
      change _ = (∑ i : Fin k, ((fromBlocks 1 0 0 0).mulVec c) (Sum.inl i) • A₀.mulVecLin (bV i).1) +
          (∑ j : Fin m, ((fromBlocks 1 0 0 0).mulVec c) (Sum.inr j) • (bU j).1)
      simp [fromBlocks, Matrix.mulVec, dotProduct, Fintype.sum_sum_type, Matrix.one_apply]
    ext a b
    have := congr_fun (hmul (Pi.single b 1)) a
    simpa [Matrix.mulVec, dotProduct, Pi.single_apply] using this
  let T : Submodule ℂ (Matrix (Fin k ⊕ Fin m) (Fin k ⊕ Fin m) ℂ) := S.map Ψ.toLinearMap
  have hT_dim : Module.finrank ℂ T = Module.finrank ℂ S := LinearEquiv.finrank_map_eq Ψ S
  have hJ_mem : fromBlocks (1 : Matrix (Fin k) (Fin k) ℂ) 0 0 0 ∈ T :=
    ⟨A₀, hA₀, hΨ_A0⟩
  have hT_rank : ∀ B ∈ T, B.rank ≤ k := by
    rintro B ⟨A, hA, rfl⟩
    change (Ψ A).rank ≤ k
    rw [hΨ_rank]; exact hS_k A hA
  obtain ⟨hbound, hW0, heq_imp⟩ := flanders_normalized k m T hJ_mem hT_rank
  rw [hT_dim, hkm] at hbound
  refine ⟨hbound.trans (Nat.mul_le_mul_left n hk_le_r), fun heq => ?_⟩
  have hk_eq_r : k = r := by
    have : n * r ≤ n * k := heq ▸ hbound
    exact le_antisymm hk_le_r (Nat.le_of_mul_le_mul_left this (by omega))
  rw [hT_dim, hkm] at heq_imp
  rcases heq_imp (by rw [hk_eq_r]; exact heq) with hZ0 | hY0
  · left
    let U : Submodule ℂ (Fin n → ℂ) := R₀
    refine ⟨U, by rw [hR₀_dim, hk_eq_r], fun A hA => ?_⟩
    have hZ : (Ψ A).toBlocks₂₁ = 0 := hZ0 (Ψ A) ⟨A, hA, rfl⟩
    have hW : (Ψ A).toBlocks₂₂ = 0 := hW0 (Ψ A) ⟨A, hA, rfl⟩
    rintro _ ⟨x, rfl⟩
    set c := e₁_equiv.symm x
    have hAx : A.mulVecLin x = e₂_equiv ((Ψ A).mulVecLin c) := by
      rw [hΨ_mulVec, e₁_equiv.apply_symm_apply, e₂_equiv.apply_symm_apply]
    rw [hAx]
    change (∑ i : Fin k, ((Ψ A).mulVec c) (Sum.inl i) • A₀.mulVecLin (bV i).1) +
        (∑ j : Fin m, ((Ψ A).mulVec c) (Sum.inr j) • (bU j).1) ∈ R₀
    have hzero_inr : ∀ j : Fin m, ((Ψ A).mulVec c) (Sum.inr j) = 0 := by
      intro j
      rw [Matrix.mulVec, dotProduct, Fintype.sum_sum_type]
      have h1 : ∀ i, Ψ A (Sum.inr j) (Sum.inl i) = (Ψ A).toBlocks₂₁ j i := fun _ => rfl
      have h2 : ∀ i, Ψ A (Sum.inr j) (Sum.inr i) = (Ψ A).toBlocks₂₂ j i := fun _ => rfl
      simp [h1, h2, hZ, hW]
    simp only [hzero_inr, zero_smul, Finset.sum_const_zero, add_zero]
    exact Submodule.sum_mem _ fun i _ => R₀.smul_mem _ ⟨(bV i).1, rfl⟩
  · right
    let W : Submodule ℂ (Fin n → ℂ) := K₀
    refine ⟨W, by rw [hK₀_dim]; dsimp [m]; rw [hk_eq_r], fun A hA x hx => ?_⟩
    have hY : (Ψ A).toBlocks₁₂ = 0 := hY0 (Ψ A) ⟨A, hA, rfl⟩
    have hW : (Ψ A).toBlocks₂₂ = 0 := hW0 (Ψ A) ⟨A, hA, rfl⟩
    rw [LinearMap.mem_ker]
    set c := e₁_equiv.symm x
    have hcinl : ∀ i : Fin k, c (Sum.inl i) = 0 := by
      have hx' : e₁_equiv c = x := e₁_equiv.apply_symm_apply x
      change (∑ i : Fin k, c (Sum.inl i) • (bV i).1) +
          (∑ j : Fin m, c (Sum.inr j) • (bK j).1) = x at hx'
      have hmem : ∑ i : Fin k, c (Sum.inl i) • (bV i).1 ∈ V₀ ⊓ K₀ :=
        ⟨Submodule.sum_mem _ fun i _ => V₀.smul_mem _ (bV i).2, by
          have : ∑ i : Fin k, c (Sum.inl i) • (bV i).1 =
              x - ∑ j : Fin m, c (Sum.inr j) • (bK j).1 := eq_sub_of_add_eq hx'
          rw [this]
          exact K₀.sub_mem hx (Submodule.sum_mem _ fun j _ => K₀.smul_mem _ (bK j).2)⟩
      rw [hV₀_compl.symm.inf_eq_bot, Submodule.mem_bot] at hmem
      have hli := bV.linearIndependent
      rw [Fintype.linearIndependent_iff] at hli
      exact hli _ (Subtype.ext (by simpa using hmem))
    have hAx : A.mulVecLin x = e₂_equiv ((Ψ A).mulVecLin c) := by
      rw [hΨ_mulVec, e₁_equiv.apply_symm_apply, e₂_equiv.apply_symm_apply]
    rw [hAx]
    have h0 : (Ψ A).mulVecLin c = 0 := by
      ext (i | j)
      · simp [Matrix.mulVec, dotProduct, Fintype.sum_sum_type, hcinl]
        change ∑ b : Fin m, (Ψ A).toBlocks₁₂ i b * c (Sum.inr b) = 0
        simp [hY]
      · simp [Matrix.mulVec, dotProduct, Fintype.sum_sum_type, hcinl]
        change ∑ b : Fin m, (Ψ A).toBlocks₂₂ j b * c (Sum.inr b) = 0
        simp [hW]
    rw [h0, map_zero]
