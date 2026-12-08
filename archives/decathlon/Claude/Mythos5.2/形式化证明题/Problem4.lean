import Mathlib.Combinatorics.SetFamily.Compression.Down
import Mathlib.Analysis.MeanInequalities
import Mathlib.Data.Finset.Interval
import Mathlib.Tactic

open Finset

section P4

variable {α : Type*} [DecidableEq α]

lemma p4_arith (a b : ℕ) (hab : a ≤ b) : (4 * a) ^ a * b ^ b ≤ (a + b) ^ (a + b) := by
  obtain ⟨c, rfl⟩ := Nat.exists_eq_add_of_le hab
  have h1 : 4 * a * (a + c) ≤ (a + (a + c)) ^ 2 := by nlinarith [sq_nonneg c]
  have h2 : (4 * a * (a + c)) ^ a ≤ ((a + (a + c)) ^ 2) ^ a := Nat.pow_le_pow_left h1 a
  have h3 : (a + c) ^ c ≤ (a + (a + c)) ^ c := Nat.pow_le_pow_left (by omega) c
  calc (4 * a) ^ a * (a + c) ^ (a + c)
      = (4 * a * (a + c)) ^ a * (a + c) ^ c := by
        rw [pow_add, mul_pow (4 * a) (a + c) a, mul_assoc]
    _ ≤ ((a + (a + c)) ^ 2) ^ a * (a + (a + c)) ^ c := Nat.mul_le_mul h2 h3
    _ = (a + (a + c)) ^ (a + (a + c)) := by
        rw [← pow_mul, ← pow_add]; congr 1; ring

lemma p4_self_pow_pos (n : ℕ) : 0 < n ^ n := by
  rcases Nat.eq_zero_or_pos n with rfl | h
  · simp
  · positivity

/-- Edge-isoperimetric inequality for up-sets, in multiplicative form. -/
lemma p4_upset (s : Finset α) : ∀ U : Finset (Finset α), (∀ B ∈ U, B ⊆ s) →
    (∀ B ∈ U, ∀ i ∈ s, insert i B ∈ U) →
    2 ^ (2 * s.card * U.card) ≤ U.card ^ U.card * 2 ^ (2 * ∑ B ∈ U, B.card) := by
  induction s using Finset.induction_on with
  | empty =>
    intro U _ _
    simp only [card_empty, mul_zero, zero_mul, pow_zero]
    exact Nat.mul_pos (p4_self_pow_pos _) (by positivity)
  | insert a s' ha ih =>
    intro U hU hup
    have hcard : (U.memberSubfamily a).card + (U.nonMemberSubfamily a).card = U.card :=
      card_memberSubfamily_add_card_nonMemberSubfamily a U
    have hsub : U.nonMemberSubfamily a ⊆ U.memberSubfamily a := by
      intro B hB
      rw [mem_nonMemberSubfamily] at hB
      rw [mem_memberSubfamily]
      exact ⟨hup B hB.1 a (mem_insert_self a s'), hB.2⟩
    have hle : (U.nonMemberSubfamily a).card ≤ (U.memberSubfamily a).card := card_le_card hsub
    have h0 := ih (U.nonMemberSubfamily a) (by
      intro B hB
      rw [mem_nonMemberSubfamily] at hB
      exact (subset_insert_iff_of_notMem hB.2).mp (hU B hB.1)) (by
      intro B hB i hi
      rw [mem_nonMemberSubfamily] at hB ⊢
      refine ⟨hup B hB.1 i (mem_insert_of_mem hi), ?_⟩
      intro h
      rcases mem_insert.mp h with h | h
      · exact ha (h ▸ hi)
      · exact hB.2 h)
    have h1 := ih (U.memberSubfamily a) (by
      intro B hB
      rw [mem_memberSubfamily] at hB
      have := hU _ hB.1
      exact (subset_insert_iff_of_notMem hB.2).mp ((subset_insert a B).trans this)) (by
      intro B hB i hi
      rw [mem_memberSubfamily] at hB ⊢
      have hia : i ≠ a := fun h => ha (h ▸ hi)
      refine ⟨?_, ?_⟩
      · rw [Finset.insert_comm]
        exact hup _ hB.1 i (mem_insert_of_mem hi)
      · intro h
        rcases mem_insert.mp h with h | h
        · exact hia h.symm
        · exact hB.2 h)
    have hsum : ∑ B ∈ U, B.card = ∑ B ∈ U.nonMemberSubfamily a, B.card +
        ∑ B ∈ U.memberSubfamily a, B.card + (U.memberSubfamily a).card := by
      have e1 := sum_filter_add_sum_filter_not U (fun B => a ∈ B) (fun B => B.card)
      have e2 : ∑ B ∈ U.memberSubfamily a, (B.card + 1) =
          ∑ B ∈ U.filter (fun B => a ∈ B), B.card := by
        unfold memberSubfamily
        rw [sum_image]
        · refine sum_congr rfl fun B hB => ?_
          exact card_erase_add_one (mem_filter.mp hB).2
        · intro B hB B' hB' h
          have hB := (mem_filter.mp (mem_coe.mp hB)).2
          have hB' := (mem_filter.mp (mem_coe.mp hB')).2
          simp only at h
          rw [← insert_erase hB, ← insert_erase hB', h]
      rw [sum_add_distrib, sum_const, smul_eq_mul, mul_one] at e2
      have e3 : ∑ B ∈ U.nonMemberSubfamily a, B.card =
          ∑ B ∈ U.filter (fun B => ¬ a ∈ B), B.card := rfl
      omega
    rw [card_insert_of_notMem ha, ← hcard, hsum]
    set m0 := (U.nonMemberSubfamily a).card
    set m1 := (U.memberSubfamily a).card
    set S0 := ∑ B ∈ U.nonMemberSubfamily a, B.card
    set S1 := ∑ B ∈ U.memberSubfamily a, B.card
    set n' := s'.card
    calc 2 ^ (2 * (n' + 1) * (m1 + m0))
        = 2 ^ (2 * n' * m0) * 2 ^ (2 * n' * m1) * 4 ^ m0 * 2 ^ (2 * m1) := by
          rw [show (4 : ℕ) = 2 ^ 2 by norm_num, ← pow_mul, ← pow_add, ← pow_add, ← pow_add]
          congr 1; ring
      _ ≤ (m0 ^ m0 * 2 ^ (2 * S0)) * (m1 ^ m1 * 2 ^ (2 * S1)) * 4 ^ m0 * 2 ^ (2 * m1) := by
          gcongr
      _ = ((4 * m0) ^ m0 * m1 ^ m1) * 2 ^ (2 * (S0 + S1 + m1)) := by
          rw [mul_pow]; ring
      _ ≤ (m1 + m0) ^ (m1 + m0) * 2 ^ (2 * (S0 + S1 + m1)) := by
          gcongr
          have := p4_arith m0 m1 hle
          rwa [add_comm m0 m1] at this

/-- Reimer's up-compression. -/
lemma p4_compress (F : Finset (Finset α)) (hF : ∀ a ∈ F, ∀ b ∈ F, a ∪ b ∈ F) (P : Finset α) :
    ∃ ψ : Finset α → Finset α,
      Set.InjOn ψ (F : Set (Finset α)) ∧ (∀ A ∈ F, A ⊆ ψ A ∧ ψ A ⊆ A ∪ P) ∧
      (∀ D ∈ F.image ψ, ∀ C ∈ F, D ∪ C ∈ F.image ψ) ∧
      (∀ D ∈ F.image ψ, ∀ i ∈ P, insert i D ∈ F.image ψ) ∧
      (∀ A ∈ F, ∀ C ∈ F, A ⊆ C → C ⊆ ψ A → C = A) := by
  induction P using Finset.induction_on with
  | empty =>
    refine ⟨id, Set.injOn_id _, fun A _ => ⟨subset_rfl, by simp⟩, ?_, by simp, ?_⟩
    · intro D hD C hC
      simp only [image_id] at hD ⊢
      exact hF D hD C hC
    · intro A _ C _ h1 h2
      exact subset_antisymm h2 h1
  | insert i P hi ih =>
    obtain ⟨ψ, h1, h2, h3, h4, h5⟩ := ih
    set G := F.image ψ with hG
    let up : Finset α → Finset α := fun B => if insert i B ∈ G then B else insert i B
    have hup_pos : ∀ B, insert i B ∈ G → up B = B := fun B h => if_pos h
    have hup_neg : ∀ B, insert i B ∉ G → up B = insert i B := fun B h => if_neg h
    have hchar : ∀ D, D ∈ G.image up ↔
        (i ∈ D ∧ (D ∈ G ∨ D.erase i ∈ G)) ∨ (D ∈ G ∧ insert i D ∈ G) := by
      intro D
      constructor
      · intro hD
        obtain ⟨B, hB, rfl⟩ := mem_image.mp hD
        by_cases hins : insert i B ∈ G
        · right
          rw [hup_pos B hins]
          exact ⟨hB, hins⟩
        · left
          rw [hup_neg B hins]
          refine ⟨mem_insert_self i B, Or.inr ?_⟩
          have hiB : i ∉ B := fun h => hins (by rwa [insert_eq_of_mem h])
          rwa [erase_insert hiB]
      · rintro (⟨hiD, hD | hD⟩ | ⟨hD, hD'⟩)
        · refine mem_image.mpr ⟨D, hD, ?_⟩
          apply hup_pos
          rwa [insert_eq_of_mem hiD]
        · by_cases hDG : D ∈ G
          · refine mem_image.mpr ⟨D, hDG, ?_⟩
            apply hup_pos
            rwa [insert_eq_of_mem hiD]
          · refine mem_image.mpr ⟨D.erase i, hD, ?_⟩
            rw [hup_neg]
            · exact insert_erase hiD
            · rwa [insert_erase hiD]
        · exact mem_image.mpr ⟨D, hD, hup_pos D hD'⟩
    have himg : F.image (up ∘ ψ) = G.image up := by rw [hG, image_image]
    have hupinj : Set.InjOn up (G : Set (Finset α)) := by
      intro B hB B' hB' h
      have hB : B ∈ G := mem_coe.mp hB
      have hB' : B' ∈ G := mem_coe.mp hB'
      by_cases c1 : insert i B ∈ G <;> by_cases c2 : insert i B' ∈ G
      · rwa [hup_pos B c1, hup_pos B' c2] at h
      · rw [hup_pos B c1, hup_neg B' c2] at h
        exact absurd (h ▸ hB) c2
      · rw [hup_neg B c1, hup_pos B' c2] at h
        exact absurd (h ▸ hB') c1
      · rw [hup_neg B c1, hup_neg B' c2] at h
        have hiB : i ∉ B := fun h => c1 (by rwa [insert_eq_of_mem h])
        have hiB' : i ∉ B' := fun h => c2 (by rwa [insert_eq_of_mem h])
        rw [← erase_insert hiB, ← erase_insert hiB', h]
    refine ⟨up ∘ ψ, ?_, ?_, ?_, ?_, ?_⟩
    · -- injectivity
      refine hupinj.comp h1 ?_
      intro A hA
      exact mem_coe.mpr (mem_image_of_mem ψ (mem_coe.mp hA))
    · -- bounds
      intro A hA
      obtain ⟨hA1, hA2⟩ := h2 A hA
      simp only [Function.comp]
      by_cases c : insert i (ψ A) ∈ G
      · rw [hup_pos _ c]
        refine ⟨hA1, hA2.trans ?_⟩
        exact union_subset_union subset_rfl (subset_insert i P)
      · rw [hup_neg _ c]
        refine ⟨hA1.trans (subset_insert _ _), ?_⟩
        intro x hx
        rcases mem_insert.mp hx with rfl | hx
        · exact mem_union_right _ (mem_insert_self _ _)
        · rcases mem_union.mp (hA2 hx) with h | h
          · exact mem_union_left _ h
          · exact mem_union_right _ (mem_insert_of_mem h)
    · -- closure under union with F
      rw [himg]
      intro D hD C hC
      rw [hchar] at hD ⊢
      rcases hD with ⟨hiD, hD | hD⟩ | ⟨hD, hD'⟩
      · left
        exact ⟨mem_union_left _ hiD, Or.inl (h3 D hD C hC)⟩
      · left
        refine ⟨mem_union_left _ hiD, ?_⟩
        have hu := h3 _ hD C hC
        by_cases hiC : i ∈ C
        · left
          have : D.erase i ∪ C = D ∪ C := by
            ext x
            simp only [mem_union, mem_erase]
            constructor
            · rintro (⟨_, h⟩ | h)
              · exact Or.inl h
              · exact Or.inr h
            · rintro (h | h)
              · by_cases hx : x = i
                · exact Or.inr (hx ▸ hiC)
                · exact Or.inl ⟨hx, h⟩
              · exact Or.inr h
          rwa [this] at hu
        · right
          have : (D ∪ C).erase i = D.erase i ∪ C := by
            ext x
            simp only [mem_union, mem_erase]
            constructor
            · rintro ⟨hx, h | h⟩
              · exact Or.inl ⟨hx, h⟩
              · exact Or.inr h
            · rintro (⟨hx, h⟩ | h)
              · exact ⟨hx, Or.inl h⟩
              · exact ⟨fun hx => hiC (hx ▸ h), Or.inr h⟩
          rwa [this]
      · right
        refine ⟨h3 D hD C hC, ?_⟩
        have := h3 _ hD' C hC
        rwa [insert_union] at this
    · -- up-set property
      rw [himg]
      intro D hD j hj
      rw [hchar] at hD ⊢
      rcases mem_insert.mp hj with rfl | hjP
      · rcases hD with ⟨hiD, hD⟩ | ⟨hD, hD'⟩
        · rw [insert_eq_of_mem hiD]
          exact Or.inl ⟨hiD, hD⟩
        · left
          exact ⟨mem_insert_self _ _, Or.inl hD'⟩
      · have hji : j ≠ i := fun h => hi (h ▸ hjP)
        rcases hD with ⟨hiD, hD | hD⟩ | ⟨hD, hD'⟩
        · left
          exact ⟨mem_insert_of_mem hiD, Or.inl (h4 D hD j hjP)⟩
        · left
          refine ⟨mem_insert_of_mem hiD, Or.inr ?_⟩
          rw [erase_insert_of_ne hji]
          exact h4 _ hD j hjP
        · right
          refine ⟨h4 D hD j hjP, ?_⟩
          rw [Finset.insert_comm]
          exact h4 _ hD' j hjP
    · -- disjointness property
      intro A hA C hC hAC hCup
      simp only [Function.comp] at hCup
      by_cases c : insert i (ψ A) ∈ G
      · rw [hup_pos _ c] at hCup
        exact h5 A hA C hC hAC hCup
      · rw [hup_neg _ c] at hCup
        by_cases hiC : i ∈ C
        · exfalso
          apply c
          have hu := h3 (ψ A) (mem_image_of_mem ψ hA) C hC
          have : ψ A ∪ C = insert i (ψ A) := by
            apply subset_antisymm
            · exact union_subset (subset_insert _ _) hCup
            · exact insert_subset (mem_union_right _ hiC) subset_union_left
          rwa [this] at hu
        · exact h5 A hA C hC hAC ((subset_insert_iff_of_notMem hiC).mp hCup)

lemma p4_amgm {ι : Type*} (A : Finset ι) (d : ι → ℕ) :
    A.card ^ A.card * 2 ^ (∑ a ∈ A, d a) ≤ (∑ a ∈ A, 2 ^ d a) ^ A.card := by
  rcases A.eq_empty_or_nonempty with rfl | hne
  · simp
  set m := A.card with hm
  have hmpos : 0 < m := card_pos.mpr hne
  have key : (m : ℝ) ^ m * 2 ^ (∑ a ∈ A, d a) ≤ (∑ a ∈ A, (2 : ℝ) ^ d a) ^ m := by
    have h := Real.geom_mean_le_arith_mean_weighted A (fun _ => (m : ℝ)⁻¹)
      (fun a => (2 : ℝ) ^ d a) (fun _ _ => by positivity)
      (by rw [sum_const, nsmul_eq_mul, ← hm]; field_simp) (fun _ _ => by positivity)
    have h' := pow_le_pow_left₀ (prod_nonneg fun a _ => by positivity) h m
    rw [← prod_pow] at h'
    have e : ∀ a ∈ A, (((2 : ℝ) ^ d a) ^ ((m : ℝ)⁻¹)) ^ m = 2 ^ d a :=
      fun a _ => Real.rpow_inv_natCast_pow (by positivity) hmpos.ne'
    rw [prod_congr rfl e, prod_pow_eq_pow_sum, ← mul_sum, mul_pow, inv_pow] at h'
    have hmm : (0 : ℝ) < (m : ℝ) ^ m := by positivity
    calc (m : ℝ) ^ m * 2 ^ (∑ a ∈ A, d a)
        ≤ (m : ℝ) ^ m * (((m : ℝ) ^ m)⁻¹ * (∑ a ∈ A, (2 : ℝ) ^ d a) ^ m) := by gcongr
      _ = (∑ a ∈ A, (2 : ℝ) ^ d a) ^ m := by field_simp
  exact_mod_cast key

end P4

theorem problem4 {α : Type*} [DecidableEq α]
    (A : Finset (Finset α)) (hA : A.Nonempty)
    (hunion : ∀ a ∈ A, ∀ b ∈ A, a ∪ b ∈ A) :
    A.card ^ A.card ≤ 2 ^ (2 * ∑ a ∈ A, a.card) := by
  set s := A.biUnion id with hs
  have hsub : ∀ a ∈ A, a ⊆ s := fun a ha => subset_biUnion_of_mem id ha
  obtain ⟨ψ, h1, h2, h3, h4, h5⟩ := p4_compress A hunion s
  have h2' : ∀ a ∈ A, a ⊆ ψ a ∧ ψ a ⊆ s := fun a ha =>
    ⟨(h2 a ha).1, (h2 a ha).2.trans (union_subset (hsub a ha) subset_rfl)⟩
  have hm : 0 < A.card := card_pos.mpr hA
  have hcardimg : (A.image ψ).card = A.card := card_image_of_injOn h1
  have hI := p4_upset s (A.image ψ) (by
    intro B hB
    obtain ⟨a, ha, rfl⟩ := mem_image.mp hB
    exact (h2' a ha).2) h4
  rw [hcardimg, sum_image h1] at hI
  have ha : ∑ a ∈ A, 2 ^ ((ψ a).card - a.card) ≤ 2 ^ s.card := by
    have hdisj : (A : Set (Finset α)).PairwiseDisjoint (fun x => Finset.Icc x (ψ x)) := by
      intro x hx y hy hxy
      have hx : x ∈ A := mem_coe.mp hx
      have hy : y ∈ A := mem_coe.mp hy
      simp only [Function.onFun]
      rw [Finset.disjoint_left]
      intro X hX hX'
      rw [Finset.mem_Icc] at hX hX'
      apply hxy
      have hxy' : x ∪ y ∈ A := hunion x hx y hy
      have e1 := h5 x hx (x ∪ y) hxy' subset_union_left
        ((union_subset hX.1 hX'.1).trans hX.2)
      have e2 := h5 y hy (x ∪ y) hxy' subset_union_right
        ((union_subset hX.1 hX'.1).trans hX'.2)
      exact e1.symm.trans e2
    have hcard := card_biUnion hdisj
    have hsubset : A.biUnion (fun x => Finset.Icc x (ψ x)) ⊆ s.powerset := by
      intro X hX
      obtain ⟨x, hx, hX⟩ := mem_biUnion.mp hX
      rw [mem_powerset]
      exact (Finset.mem_Icc.mp hX).2.trans (h2' x hx).2
    have hle := card_le_card hsubset
    rw [hcard, card_powerset] at hle
    calc ∑ a ∈ A, 2 ^ ((ψ a).card - a.card)
        = ∑ a ∈ A, (Finset.Icc a (ψ a)).card :=
          sum_congr rfl fun a ha => (card_Icc_finset (h2' a ha).1).symm
      _ ≤ 2 ^ s.card := hle
  have hb := p4_amgm A (fun a => (ψ a).card - a.card)
  have hc : A.card ^ A.card * 2 ^ (∑ a ∈ A, ((ψ a).card - a.card)) ≤ 2 ^ (s.card * A.card) := by
    calc A.card ^ A.card * 2 ^ (∑ a ∈ A, ((ψ a).card - a.card))
        ≤ (∑ a ∈ A, 2 ^ ((ψ a).card - a.card)) ^ A.card := hb
      _ ≤ (2 ^ s.card) ^ A.card := Nat.pow_le_pow_left ha _
      _ = 2 ^ (s.card * A.card) := by rw [← pow_mul]
  have hd : ∑ a ∈ A, (ψ a).card = ∑ a ∈ A, a.card + ∑ a ∈ A, ((ψ a).card - a.card) := by
    rw [← sum_add_distrib]
    refine sum_congr rfl fun a ha => ?_
    have := card_le_card (h2' a ha).1
    omega
  rw [hd] at hI
  generalize (∑ a ∈ A, ((ψ a).card - a.card)) = d at hc hI
  generalize (∑ a ∈ A, a.card) = S at hI ⊢
  generalize A.card = m at hc hI hm ⊢
  have he : (m ^ m * 2 ^ d) * (m ^ m * 2 ^ d) ≤ (m ^ m * 2 ^ d) * (2 ^ d * 2 ^ (2 * S)) := by
    calc (m ^ m * 2 ^ d) * (m ^ m * 2 ^ d) ≤ 2 ^ (s.card * m) * 2 ^ (s.card * m) :=
          Nat.mul_le_mul hc hc
      _ = 2 ^ (2 * s.card * m) := by rw [← pow_add]; congr 1; ring
      _ ≤ m ^ m * 2 ^ (2 * (S + d)) := hI
      _ = (m ^ m * 2 ^ d) * (2 ^ d * 2 ^ (2 * S)) := by ring
  have hpos : 0 < m ^ m * 2 ^ d := Nat.mul_pos (p4_self_pow_pos m) (by positivity)
  have h6 := Nat.le_of_mul_le_mul_left he hpos
  rw [mul_comm (m ^ m) (2 ^ d)] at h6
  exact Nat.le_of_mul_le_mul_left h6 (by positivity)

